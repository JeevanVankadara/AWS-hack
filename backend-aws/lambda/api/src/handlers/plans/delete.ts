import { DeleteCommand } from '@aws-sdk/lib-dynamodb';
import { requireOrganiser } from '../../lib/access';
import { getUserId } from '../../lib/auth';
import { ddb, isConditionFailure, keys, tableName } from '../../lib/db';
import { readVersion } from '../../lib/plans';
import { conflict, noContent, pathParam, withErrors } from '../../lib/response';
import type { AuthedEvent } from '../../lib/types';

/** DELETE /marriages/{marriageId}/plans/{version} — organiser throws a draft away. Approved plans stay. */
export const handler = withErrors(async (event: AuthedEvent) => {
  const userId = getUserId(event);
  const marriageId = pathParam(event, 'marriageId');
  await requireOrganiser(marriageId, userId);
  const version = readVersion(pathParam(event, 'version'));

  try {
    await ddb.send(
      new DeleteCommand({
        TableName: tableName(),
        Key: { PK: keys.marriagePk(marriageId), SK: keys.planSk(version) },
        ConditionExpression: 'attribute_not_exists(PK) OR #status = :draft',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: { ':draft': 'draft' },
      }),
    );
  } catch (err) {
    if (isConditionFailure(err)) throw conflict('An approved plan cannot be removed');
    throw err;
  }
  return noContent();
});
