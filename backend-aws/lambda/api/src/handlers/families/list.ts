import { requireOrganiser } from '../../lib/access';
import { getUserId } from '../../lib/auth';
import { keys, queryAll } from '../../lib/db';
import { toFamilyDetail } from '../../lib/families';
import { json, pathParam, withErrors } from '../../lib/response';
import type { AuthedEvent, ClashItem, FamilyItem, PersonItem, TableItem } from '../../lib/types';

/**
 * GET /marriages/{marriageId}/families — organiser sees every family with its head, people and clashes.
 * One query reads the whole marriage, because everything shares its partition key.
 */
export const handler = withErrors(async (event: AuthedEvent) => {
  const userId = getUserId(event);
  const marriageId = pathParam(event, 'marriageId');
  await requireOrganiser(marriageId, userId);

  const items = await queryAll<TableItem>({
    KeyConditionExpression: 'PK = :pk',
    ExpressionAttributeValues: { ':pk': keys.marriagePk(marriageId) },
  });
  const families = items.filter((i): i is FamilyItem => i.entity === 'Family');
  const people = items.filter((i): i is PersonItem => i.entity === 'Person');
  const clashes = items.filter((i): i is ClashItem => i.entity === 'Clash');

  return json(200, {
    families: families
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((f) => toFamilyDetail(f, people, clashes)),
  });
});
