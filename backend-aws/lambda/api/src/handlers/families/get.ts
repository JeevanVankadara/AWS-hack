import { getFamily, requireMember } from '../../lib/access';
import { getUserId } from '../../lib/auth';
import { keys, queryAll } from '../../lib/db';
import { toFamilyDetail } from '../../lib/families';
import { forbidden, json, pathParam, withErrors } from '../../lib/response';
import type { AuthedEvent, PersonItem } from '../../lib/types';

/**
 * GET /marriages/{marriageId}/families/{familyId} — the organiser, or anyone in this family (head or member), sees its details.
 * Members can only read; changes still need the head or organiser (PUT and the people routes check that).
 */
export const handler = withErrors(async (event: AuthedEvent) => {
  const userId = getUserId(event);
  const marriageId = pathParam(event, 'marriageId');
  const familyId = pathParam(event, 'familyId');
  const member = await requireMember(marriageId, userId);
  if (member.role !== 'organiser' && member.familyId !== familyId) throw forbidden('You can only see your own family');
  const family = await getFamily(marriageId, familyId);

  const people = await queryAll<PersonItem>({
    KeyConditionExpression: 'PK = :pk AND begins_with(SK, :sk)',
    ExpressionAttributeValues: { ':pk': keys.marriagePk(marriageId), ':sk': keys.personPrefix(familyId) },
  });

  return json(200, { family: toFamilyDetail(family, people, member.role === 'organiser') });
});
