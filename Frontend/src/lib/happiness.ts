import { getTable } from "./hall";
import type { Family, Person, Plan, Relation } from "./types";

/** How much each wish counts. The same order of importance as the solver's problems. */
const WISH = { apart: 10, seated: 6, wheelchair: 5, elder: 4, near: 3, whole: 2, stage: 2 };

/** Close families should sit in rows A-C, as in the rule checker on the server. */
const STAGE_MAX_ROW = 2;

export interface Happiness {
  /** 0-100: the average over everyone who is coming. */
  score: number;
  /** familyId -> 0-100, for every family that is coming and has people. */
  families: Map<string, number>;
}

/**
 * How happy people should be with a plan. A family scores the share of its wishes that came true:
 * a seat for everyone, sitting as one family, warm elders, wheelchairs near a door, close family near
 * the stage, and being near or away from the families the organiser marked.
 * Null when nobody is coming.
 */
export function planHappiness(
  plan: Plan,
  families: Family[],
  people: Person[],
  relations: Relation[],
): Happiness | null {
  const broken = new Set(plan.problems.map((p) => p.id));
  const members = new Map<string, Person[]>();
  for (const f of families) if (f.rsvp === "yes") members.set(f.familyId, []);
  for (const p of people) members.get(p.familyId)?.push(p);

  const scores = new Map<string, number>();
  let total = 0;
  let count = 0;
  for (const f of families) {
    const group = members.get(f.familyId);
    if (!group?.length) continue;

    let wished = 0;
    let met = 0;
    const wish = (weight: number, share: number) => {
      wished += weight;
      met += weight * share;
    };

    const seated = group.filter((p) => plan.seats[p.personId]);
    if (seated.length > 0) {
      wish(WISH.seated, seated.length / group.length);
      wish(WISH.whole, broken.has(`split-${f.familyId}`) ? 0 : 1);
      for (const p of seated) {
        if (p.elder) wish(WISH.elder, broken.has(`elder-${p.personId}`) ? 0 : 1);
        if (p.wheelchair) wish(WISH.wheelchair, broken.has(`wheel-${p.personId}`) ? 0 : 1);
      }
      if (f.close) {
        const near = seated.filter((p) => (getTable(plan.seats[p.personId]?.table ?? "")?.rowIndex ?? Infinity) <= STAGE_MAX_ROW);
        wish(WISH.stage, near.length / seated.length);
      }
      for (const r of relations) {
        if (r.a !== f.familyId && r.b !== f.familyId) continue;
        const other = members.get(r.a === f.familyId ? r.b : r.a);
        if (!other?.some((p) => plan.seats[p.personId])) continue;
        const pair = [r.a, r.b].sort().join("|");
        if (r.type === "dislike") wish(WISH.apart, broken.has(`apart-${pair}`) ? 0 : 1);
        else wish(WISH.near, broken.has(`together-${pair}`) ? 0 : 1);
      }
    }

    const share = wished > 0 ? met / wished : 0; // a family without any seat is at 0
    scores.set(f.familyId, Math.round(share * 100));
    total += share * group.length;
    count += group.length;
  }
  return count > 0 ? { score: Math.round((total / count) * 100), families: scores } : null;
}
