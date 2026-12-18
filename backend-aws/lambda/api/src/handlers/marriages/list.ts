import { roleOf } from '../../lib/access';
import { getUserId } from '../../lib/auth';
import { batchGetAll, GSI1, keys, queryAll, type ItemKey } from '../../lib/db';
import { toMarriage } from '../../lib/marriages';
import { json, withErrors } from '../../lib/response';
import type { AuthedEvent, FamilyItem, MarriageItem, MemberItem } from '../../lib/types';

/** GET /marriages — marriages the user organises or has joined, soonest wedding date first. */
export const handler = withErrors(async (event: AuthedEvent) => {
  const userId = getUserId(event);

  const memberships = await queryAll<MemberItem>({
    IndexName: GSI1,
    KeyConditionExpression: 'GSI1PK = :pk AND begins_with(GSI1SK, :sk)',
    ExpressionAttributeValues: { ':pk': keys.userPk(userId), ':sk': keys.marriagePrefix },
  });

  // Read each marriage, plus the family for guests (to know if they are its head).
  const wanted: ItemKey[] = memberships.flatMap((m) => {
    const pk = keys.marriagePk(m.marriageId);
    return m.familyId ? [{ PK: pk, SK: keys.metaSk }, { PK: pk, SK: keys.familySk(m.familyId) }] : [{ PK: pk, SK: keys.metaSk }];
  });
  const items = await batchGetAll<MarriageItem | FamilyItem>(wanted);
  const byKey = new Map(items.map((i) => [`${i.PK}|${i.SK}`, i]));

  const now = new Date();
  const marriages = memberships
    .flatMap((m) => {
      const pk = keys.marriagePk(m.marriageId);
      const marriage = byKey.get(`${pk}|${keys.metaSk}`) as MarriageItem | undefined;
      if (!marriage) return [];
      const family = m.familyId ? (byKey.get(`${pk}|${keys.familySk(m.familyId)}`) as FamilyItem | undefined) : undefined;
      return [{ ...toMarriage(marriage, now), role: roleOf(m, family) }];
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));

  return json(200, { marriages });
});
