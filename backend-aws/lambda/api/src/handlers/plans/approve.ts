import { UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { requireOrganiser } from '../../lib/access';
import { getUserId } from '../../lib/auth';
import { ddb, isConditionFailure, keys, tableName } from '../../lib/db';
import { readVersion, toPlan } from '../../lib/plans';
import { badRequest, conflict, json, parseJsonBody, pathParam, withErrors } from '../../lib/response';
import type { AuthedEvent, PlanItem } from '../../lib/types';

/**
 * POST /marriages/{marriageId}/plans/{version}/approve — organiser makes the plan visible to families.
 * Body: { createdAt } of the draft on screen, so a draft made since then is never approved unseen.
 */
export const handler = withErrors(async (event: AuthedEvent) => {
  const userId = getUserId(event);
  const marriageId = pathParam(event, 'marriageId');
  await requireOrganiser(marriageId, userId);
  const version = readVersion(pathParam(event, 'version'));
  const { createdAt } = parseJsonBody(event);
  if (typeof createdAt !== 'string') throw badRequest('Invalid request', { createdAt: 'Required' });

  try {
    const res = await ddb.send(
      new UpdateCommand({
        TableName: tableName(),
        Key: { PK: keys.marriagePk(marriageId), SK: keys.planSk(version) },
        UpdateExpression: 'SET #status = :approved',
        ConditionExpression: 'attribute_exists(PK) AND createdAt = :createdAt',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: { ':approved': 'approved', ':createdAt': createdAt },
        ReturnValues: 'ALL_NEW',
      }),
    );
    return json(200, { plan: toPlan(res.Attributes as PlanItem) });
  } catch (err) {
    if (isConditionFailure(err)) throw conflict('This draft has been replaced. Reload to see the latest one.');
    throw err;
  }
});
