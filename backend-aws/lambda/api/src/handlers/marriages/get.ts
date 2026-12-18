import { requireMember, roleOf } from '../../lib/access';
import { getUserId } from '../../lib/auth';
import { getItem, keys } from '../../lib/db';
import { toMarriage } from '../../lib/marriages';
import { json, notFound, pathParam, withErrors } from '../../lib/response';
import type { AuthedEvent, FamilyItem, MarriageItem } from '../../lib/types';

/** GET /marriages/{marriageId} — anyone in the marriage can view it, with their role and family. */
export const handler = withErrors(async (event: AuthedEvent) => {
  const userId = getUserId(event);
  const marriageId = pathParam(event, 'marriageId');
  const member = await requireMember(marriageId, userId);

  const pk = keys.marriagePk(marriageId);
  const [marriage, family] = await Promise.all([
    getItem<MarriageItem>({ PK: pk, SK: keys.metaSk }),
    member.familyId ? getItem<FamilyItem>({ PK: pk, SK: keys.familySk(member.familyId) }) : Promise.resolve(undefined),
  ]);
  if (!marriage) throw notFound('Marriage not found');

  return json(200, {
    marriage: { ...toMarriage(marriage), role: roleOf(member, family) },
    family: family ? { familyId: family.familyId, name: family.name } : null,
  });
});
