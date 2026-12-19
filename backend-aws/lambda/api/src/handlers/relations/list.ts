import { requireOrganiser } from '../../lib/access';
import { getUserId } from '../../lib/auth';
import { keys, queryAll } from '../../lib/db';
import { RELATION_TYPES, toRelation } from '../../lib/relations';
import { badRequest, json, pathParam, withErrors } from '../../lib/response';
import type { AuthedEvent, FamilyItem, RelationItem, RelationType } from '../../lib/types';

/**
 * GET /marriages/{marriageId}/relations — organiser only. Every dislike and together relation, with family names.
 * Optional filters: ?type=dislike|together and ?familyId=<id> (relations that involve that family).
 */
export const handler = withErrors(async (event: AuthedEvent) => {
  const userId = getUserId(event);
  const marriageId = pathParam(event, 'marriageId');
  await requireOrganiser(marriageId, userId);

  const type = event.queryStringParameters?.type;
  if (type !== undefined && !(RELATION_TYPES as readonly string[]).includes(type)) {
    throw badRequest('Invalid filters', { type: 'Must be "dislike" or "together"' });
  }
  const familyId = event.queryStringParameters?.familyId;

  // Both reads stay inside the marriage's partition: only relation and family items, no people.
  const pk = keys.marriagePk(marriageId);
  const [relations, families] = await Promise.all([
    queryAll<RelationItem>({
      KeyConditionExpression: 'PK = :pk AND begins_with(SK, :sk)',
      ExpressionAttributeValues: { ':pk': pk, ':sk': keys.relationPrefix },
    }),
    queryAll<Pick<FamilyItem, 'familyId' | 'name'>>({
      KeyConditionExpression: 'PK = :pk AND begins_with(SK, :sk)',
      ExpressionAttributeValues: { ':pk': pk, ':sk': keys.familyPrefix },
      ProjectionExpression: 'familyId, #n',
      ExpressionAttributeNames: { '#n': 'name' },
    }),
  ]);
  const names = new Map(families.map((f) => [f.familyId, f.name]));

  const result = relations
    .filter((r) => type === undefined || r.type === (type as RelationType))
    .filter((r) => familyId === undefined || r.familyA === familyId || r.familyB === familyId)
    .map((r) => toRelation(r, names))
    .sort((a, b) => a.type.localeCompare(b.type) || a.familyA.name.localeCompare(b.familyA.name) || a.familyB.name.localeCompare(b.familyB.name));

  return json(200, { relations: result });
});
