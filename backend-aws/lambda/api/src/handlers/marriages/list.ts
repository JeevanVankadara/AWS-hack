import { QueryCommand, type QueryCommandOutput } from '@aws-sdk/lib-dynamodb';
import { getUserId } from '../../lib/auth';
import { ddb, keys, tableName } from '../../lib/db';
import { toMarriage } from '../../lib/marriages';
import { json, withErrors } from '../../lib/response';
import type { AuthedEvent, MarriageItem } from '../../lib/types';

/** GET /marriages — lists the signed-in organiser's marriages, soonest wedding date first. */
export const handler = withErrors(async (event: AuthedEvent) => {
  const userId = getUserId(event);

  const items: MarriageItem[] = [];
  let startKey: QueryCommandOutput['LastEvaluatedKey'];
  do {
    const page = await ddb.send(
      new QueryCommand({
        TableName: tableName(),
        KeyConditionExpression: 'PK = :pk AND begins_with(SK, :sk)',
        ExpressionAttributeValues: { ':pk': keys.userPk(userId), ':sk': keys.marriagePrefix },
        ExclusiveStartKey: startKey,
      }),
    );
    items.push(...((page.Items ?? []) as MarriageItem[]));
    startKey = page.LastEvaluatedKey;
  } while (startKey);

  const marriages = items
    .map(toMarriage)
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));

  return json(200, { marriages });
});
