import { BatchWriteCommand } from '@aws-sdk/lib-dynamodb';
import { requireOrganiser } from '../../lib/access';
import { getUserId } from '../../lib/auth';
import { ddb, keys, queryAll, tableName, type ItemKey } from '../../lib/db';
import { noContent, pathParam, withErrors } from '../../lib/response';
import type { AuthedEvent, TableItem } from '../../lib/types';

/**
 * DELETE /marriages/{marriageId}/families/{familyId} — organiser only.
 * Removes the family with everything that belongs to it: its people, the relations it is in,
 * and the memberships of guests who joined through its link (so the marriage leaves their list).
 * Safe to repeat.
 */
export const handler = withErrors(async (event: AuthedEvent) => {
  const userId = getUserId(event);
  const marriageId = pathParam(event, 'marriageId');
  const familyId = pathParam(event, 'familyId');
  await requireOrganiser(marriageId, userId);

  const items = await queryAll<TableItem>({
    KeyConditionExpression: 'PK = :pk',
    ExpressionAttributeValues: { ':pk': keys.marriagePk(marriageId) },
  });
  const doomed: ItemKey[] = items
    .filter((i) => {
      switch (i.entity) {
        case 'Family':
        case 'Person':
          return i.familyId === familyId;
        case 'Relation':
          return i.familyA === familyId || i.familyB === familyId;
        case 'Member':
          return i.role === 'guest' && i.familyId === familyId;
        default:
          return false;
      }
    })
    .map((i) => ({ PK: i.PK, SK: i.SK }));

  const table = tableName();
  for (let i = 0; i < doomed.length; i += 25) {
    let pending = doomed.slice(i, i + 25).map((Key) => ({ DeleteRequest: { Key } }));
    for (let attempt = 0; pending.length > 0; attempt++) {
      if (attempt === 5) throw new Error('DynamoDB kept deletes unprocessed');
      const res = await ddb.send(new BatchWriteCommand({ RequestItems: { [table]: pending } }));
      pending = (res.UnprocessedItems?.[table] ?? []) as typeof pending;
    }
  }
  return noContent();
});
