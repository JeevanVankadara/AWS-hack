import { requireMember } from '../../lib/access';
import { getUserId } from '../../lib/auth';
import { getItem, keys, queryAll } from '../../lib/db';
import { toGuestPlan, toPlan, toPlanRun } from '../../lib/plans';
import { json, pathParam, withErrors } from '../../lib/response';
import type { AuthedEvent, PersonItem, PlanItem, PlanRunItem } from '../../lib/types';

/**
 * GET /marriages/{marriageId}/plans — the latest approved plan and, for the organiser, the draft after it.
 * Guests get the approved plan with only their own family's seats.
 * `run` (organiser only) says whether the solver is working; the website asks again until it is not.
 */
export const handler = withErrors(async (event: AuthedEvent) => {
  const userId = getUserId(event);
  const marriageId = pathParam(event, 'marriageId');
  const member = await requireMember(marriageId, userId);
  const pk = keys.marriagePk(marriageId);

  // The run is read first: if it says "done", the plan it saved is certain to be in the second read.
  const isOrganiser = member.role === 'organiser';
  const run = isOrganiser ? await getItem<PlanRunItem>({ PK: pk, SK: keys.planRunSk }) : undefined;
  const items = await queryAll<PlanItem>({
    KeyConditionExpression: 'PK = :pk AND begins_with(SK, :prefix)',
    ExpressionAttributeValues: { ':pk': pk, ':prefix': keys.planPrefix },
    ConsistentRead: true,
  });
  const approved = items.filter((p) => p.status === 'approved').at(-1);

  if (isOrganiser) {
    const draft = items.find((p) => p.status === 'draft');
    const plans = [approved, draft].filter((p) => p !== undefined).map(toPlan);
    return json(200, { plans, run: run ? toPlanRun(run) : null });
  }

  if (!approved || !member.familyId) return json(200, { plans: [], run: null });
  const family = await queryAll<PersonItem>({
    KeyConditionExpression: 'PK = :pk AND begins_with(SK, :prefix)',
    ExpressionAttributeValues: { ':pk': pk, ':prefix': keys.personPrefix(member.familyId) },
  });
  return json(200, { plans: [toGuestPlan(approved, new Set(family.map((p) => p.personId)))], run: null });
});
