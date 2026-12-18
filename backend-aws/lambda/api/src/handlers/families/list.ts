import { requireOrganiser } from '../../lib/access';
import { getUserId } from '../../lib/auth';
import { keys, queryAll } from '../../lib/db';
import { RSVPS, toFamilyDetail } from '../../lib/families';
import { badRequest, json, pathParam, withErrors } from '../../lib/response';
import type { AuthedEvent, ClashItem, FamilyItem, FamilyRsvp, PersonItem, TableItem } from '../../lib/types';

/** Reads the optional ?rsvp=yes|no and ?joined=true|false filters. */
function readFilters(query: Record<string, string | undefined> | undefined): {
  rsvp?: FamilyRsvp;
  joined?: boolean;
} {
  const details: Record<string, string> = {};
  const filters: { rsvp?: FamilyRsvp; joined?: boolean } = {};
  const rsvp = query?.rsvp;
  if (rsvp !== undefined) {
    if ((RSVPS as readonly string[]).includes(rsvp)) filters.rsvp = rsvp as FamilyRsvp;
    else details.rsvp = 'Must be "yes" or "no"';
  }
  const joined = query?.joined;
  if (joined !== undefined) {
    if (joined === 'true' || joined === 'false') filters.joined = joined === 'true';
    else details.joined = 'Must be "true" or "false"';
  }
  if (Object.keys(details).length > 0) throw badRequest('Invalid filters', details);
  return filters;
}

/**
 * GET /marriages/{marriageId}/families — organiser sees families with their head, people and clashes.
 * Optional filters: ?rsvp=yes|no and ?joined=true|false
 *   e.g. ?joined=true&rsvp=yes → families where someone has joined and who are coming.
 * One query reads the whole marriage, because everything shares its partition key.
 */
export const handler = withErrors(async (event: AuthedEvent) => {
  const userId = getUserId(event);
  const marriageId = pathParam(event, 'marriageId');
  await requireOrganiser(marriageId, userId);
  const filters = readFilters(event.queryStringParameters);

  const items = await queryAll<TableItem>({
    KeyConditionExpression: 'PK = :pk',
    ExpressionAttributeValues: { ':pk': keys.marriagePk(marriageId) },
  });
  const families = items.filter((i): i is FamilyItem => i.entity === 'Family');
  const people = items.filter((i): i is PersonItem => i.entity === 'Person');
  const clashes = items.filter((i): i is ClashItem => i.entity === 'Clash');

  const result = families
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((f) => toFamilyDetail(f, people, clashes))
    .filter((f) => (filters.rsvp === undefined || f.rsvp === filters.rsvp))
    .filter((f) => (filters.joined === undefined || f.joined === filters.joined));

  return json(200, {
    families: result,
    summary: { families: result.length, people: result.reduce((n, f) => n + f.people.length, 0) },
  });
});
