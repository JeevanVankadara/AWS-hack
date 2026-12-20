import { InvokeCommand, LambdaClient } from '@aws-sdk/client-lambda';
import { PutCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { randomUUID } from 'node:crypto';
import { requireOrganiser } from '../../lib/access';
import { getUserId } from '../../lib/auth';
import { ddb, isConditionFailure, keys, tableName } from '../../lib/db';
import { readPlanMode, staleBefore, toPlanRun } from '../../lib/plans';
import { conflict, json, parseJsonBody, pathParam, withErrors } from '../../lib/response';
import type { AuthedEvent, PlanRunItem } from '../../lib/types';

const lambda = new LambdaClient({});

/**
 * POST /marriages/{marriageId}/plans — organiser starts the solver. Body: { mode: "adjust" | "fresh" }.
 * Replies 202 at once and the solver works in the background, because it can need longer than the
 * 30 seconds API Gateway waits. The result is a draft; see GET on the same path.
 */
export const handler = withErrors(async (event: AuthedEvent) => {
  const userId = getUserId(event);
  const marriageId = pathParam(event, 'marriageId');
  await requireOrganiser(marriageId, userId);
  const mode = readPlanMode(parseJsonBody(event));

  const now = new Date();
  const run: PlanRunItem = {
    PK: keys.marriagePk(marriageId),
    SK: keys.planRunSk,
    entity: 'PlanRun',
    marriageId,
    runId: randomUUID(),
    status: 'running',
    mode,
    startedAt: now.toISOString(),
  };
  try {
    // One run at a time per marriage, unless the last one died.
    await ddb.send(
      new PutCommand({
        TableName: tableName(),
        Item: run,
        ConditionExpression: 'attribute_not_exists(PK) OR #status <> :running OR startedAt < :stale',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: { ':running': 'running', ':stale': staleBefore(now) },
      }),
    );
  } catch (err) {
    if (isConditionFailure(err)) throw conflict('A seating plan is already being made');
    throw err;
  }

  try {
    await lambda.send(
      new InvokeCommand({
        FunctionName: process.env.SOLVER_FUNCTION,
        InvocationType: 'Event',
        Payload: JSON.stringify({ marriageId, runId: run.runId, mode }),
      }),
    );
  } catch (err) {
    await ddb.send(
      new UpdateCommand({
        TableName: tableName(),
        Key: { PK: run.PK, SK: run.SK },
        UpdateExpression: 'SET #status = :failed',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: { ':failed': 'failed' },
      }),
    );
    throw err;
  }
  return json(202, { run: toPlanRun(run, now) });
});
