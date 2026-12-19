import { requireFamilyEditor } from '../../lib/access';
import { getUserId } from '../../lib/auth';
import { keys, queryAll } from '../../lib/db';
import { toFamilyDetail } from '../../lib/families';
import { json, pathParam, withErrors } from '../../lib/response';
import type { AuthedEvent, PersonItem } from '../../lib/types';

/** GET /marriages/{marriageId}/families/{familyId} — the head (or organiser) sees the family's details. */
export const handler = withErrors(async (event: AuthedEvent) => {
  const userId = getUserId(event);
  const marriageId = pathParam(event, 'marriageId');
  const familyId = pathParam(event, 'familyId');
  const { member, family } = await requireFamilyEditor(marriageId, familyId, userId);

  const people = await queryAll<PersonItem>({
    KeyConditionExpression: 'PK = :pk AND begins_with(SK, :sk)',
    ExpressionAttributeValues: { ':pk': keys.marriagePk(marriageId), ':sk': keys.personPrefix(familyId) },
  });

  return json(200, { family: toFamilyDetail(family, people, member.role === 'organiser') });
});
