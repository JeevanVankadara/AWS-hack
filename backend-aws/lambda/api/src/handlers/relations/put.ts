import { UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { requireOrganiser } from '../../lib/access';
import { getUserId } from '../../lib/auth';
import { ddb, keys, tableName } from '../../lib/db';
import { getFamilyPair, readRelationInput, relationPair, toRelation } from '../../lib/relations';
import { json, parseJsonBody, pathParam, withErrors } from '../../lib/response';
import type { AuthedEvent, RelationItem } from '../../lib/types';

/**
 * PUT /marriages/{marriageId}/relations/{familyId}/{otherFamilyId} — organiser only.
 * Body: { type: "dislike" | "together", note?: string }. Creates the relation or replaces the one this pair
 * already has (a pair has at most one). The order of the two ids does not matter. Leaving out note removes it.
 */
export const handler = withErrors(async (event: AuthedEvent) => {
  const userId = getUserId(event);
  const marriageId = pathParam(event, 'marriageId');
  await requireOrganiser(marriageId, userId);

  const [familyA, familyB] = relationPair(pathParam(event, 'familyId'), pathParam(event, 'otherFamilyId'));
  const { type, note } = readRelationInput(parseJsonBody(event));
  const families = await getFamilyPair(marriageId, familyA, familyB);

  const now = new Date().toISOString();
  const set: Record<string, unknown> = { entity: 'Relation', marriageId, familyA, familyB, type, updatedAt: now };
  if (note !== null) set.note = note;
  const fields = Object.keys(set);
  // Every name goes through a #placeholder ("type" is a DynamoDB reserved word). createdAt is kept on a replace.
  const res = await ddb.send(
    new UpdateCommand({
      TableName: tableName(),
      Key: { PK: keys.marriagePk(marriageId), SK: keys.relationSk(familyA, familyB) },
      UpdateExpression:
        `SET ${fields.map((f) => `#${f} = :${f}`).join(', ')}, #createdAt = if_not_exists(#createdAt, :updatedAt)` +
        (note === null ? ' REMOVE #note' : ''),
      ExpressionAttributeNames: Object.fromEntries(
        [...fields, 'createdAt', ...(note === null ? ['note'] : [])].map((f) => [`#${f}`, f]),
      ),
      ExpressionAttributeValues: Object.fromEntries(fields.map((f) => [`:${f}`, set[f]])),
      ReturnValues: 'ALL_NEW',
    }),
  );

  const item = res.Attributes as RelationItem;
  const names = new Map([...families.values()].map((f) => [f.familyId, f.name]));
  return json(item.createdAt === now ? 201 : 200, { relation: toRelation(item, names) });
});
