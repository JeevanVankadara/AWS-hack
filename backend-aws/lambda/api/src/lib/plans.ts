import { badRequest, notFound } from './response';
import type { Plan, PlanItem, PlanMode, PlanRun, PlanRunItem } from './types';
import type { Body } from './validate';

/** The solver Lambda stops after 120 s, so a run older than this died without saying so. */
const RUN_LIMIT_MS = 150_000;

/** Runs started before this moment can no longer be running. */
export function staleBefore(now: Date): string {
  return new Date(now.getTime() - RUN_LIMIT_MS).toISOString();
}

export function toPlan(item: PlanItem): Plan {
  return {
    version: item.version,
    status: item.status,
    mode: item.mode,
    seats: item.seats,
    reasons: item.reasons,
    problems: item.problems,
    confidence: item.confidence,
    movedIds: item.movedIds,
    createdAt: item.createdAt,
    ...(item.check ? { check: item.check } : {}),
  };
}

/** What a guest may see: their own family's seats. Reasons and problems name families who dislike each other. */
export function toGuestPlan(item: PlanItem, personIds: ReadonlySet<string>): Plan {
  return {
    ...toPlan(item),
    seats: Object.fromEntries(Object.entries(item.seats).filter(([personId]) => personIds.has(personId))),
    reasons: {},
    problems: [],
    movedIds: [],
    check: undefined,
  };
}

export function toPlanRun(item: PlanRunItem, now: Date = new Date()): PlanRun {
  const died = item.status === 'running' && item.startedAt < staleBefore(now);
  return {
    runId: item.runId,
    status: died ? 'failed' : item.status,
    mode: item.mode,
    startedAt: item.startedAt,
    version: item.version ?? null,
  };
}

/** Validates the POST body: { mode: "adjust" | "fresh" }. */
export function readPlanMode(body: Body): PlanMode {
  if (body.mode !== 'adjust' && body.mode !== 'fresh') {
    throw badRequest('Invalid plan request', { mode: 'Must be "adjust" or "fresh"' });
  }
  return body.mode;
}

export function readVersion(text: string): number {
  if (!/^[1-9]\d{0,5}$/.test(text)) throw notFound('Plan not found');
  return Number(text);
}
