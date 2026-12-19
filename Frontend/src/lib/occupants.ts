import type { Occupant } from "@/components/floor-plan";

import { marriageFamilies } from "./store";
import type { AppState, Plan } from "./types";

/** Everyone seated by a plan, ready to draw on the floor plan. */
export function planOccupants(app: AppState, marriageId: string, plan: Plan | null): Occupant[] {
  if (!plan) return [];
  const families = marriageFamilies(app, marriageId);
  const index = new Map(families.map((f, i) => [f.familyId, { f, i }]));
  const moved = new Set(plan.movedIds);
  const out: Occupant[] = [];
  for (const p of app.people) {
    const fam = index.get(p.familyId);
    const ref = plan.seats[p.personId];
    if (!fam || !ref) continue;
    out.push({
      personId: p.personId,
      name: p.name,
      familyId: p.familyId,
      familyName: fam.f.name,
      colorIndex: fam.i,
      elder: p.elder,
      wheelchair: p.wheelchair,
      table: ref.table,
      seat: ref.seat,
      moved: moved.has(p.personId),
    });
  }
  return out.sort((a, b) => a.table.localeCompare(b.table) || a.seat - b.seat);
}
