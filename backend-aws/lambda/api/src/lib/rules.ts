/**
 * Rule checker: scores a seating plan that is already made (by the CP-SAT solver, the greedy solver or
 * by hand) and says which rules and relations hold. It never moves anyone.
 *
 * Rules follow docs/cp-sat-seating.md §2 (R1-R16). Seats use the solver's output shape:
 *   seats: { [personId]: { table: "T14", seat: 6 } }
 * A wheelchair user takes 2 places: the given seat and the next one (seat + 1).
 */
import type { HallLayout, HallTable } from './hall';
import type { FamilyItem, PersonItem, RelationItem, RelationType } from './types';

export interface SeatRef {
  table: string;
  seat: number;
}

export interface CheckInput {
  hall: HallLayout;
  families: Pick<FamilyItem, 'familyId' | 'name' | 'side' | 'rsvp' | 'close'>[];
  people: Pick<PersonItem, 'familyId' | 'personId' | 'name' | 'elder' | 'wheelchair'>[];
  relations: Pick<RelationItem, 'familyA' | 'familyB' | 'type'>[];
  seats: Record<string, SeatRef>;
}

export type RuleId = 'R1' | 'R2' | 'R4' | 'R5' | 'R6' | 'R7' | 'R8' | 'R9' | 'R10' | 'R12' | 'R13' | 'R16' | 'R17' | 'SEAT';

export interface Violation {
  rule: RuleId;
  /** hard = must never happen; soft = a preference that was not met. */
  kind: 'hard' | 'soft';
  code: string;
  message: string;
  /** Points taken off the score. */
  penalty: number;
  familyIds: string[];
  personIds: string[];
  tables: string[];
}

/** held = the relation is fully respected, partly = close but not quite, broken = not respected. */
export type RelationStatus = 'held' | 'partly' | 'broken' | 'not-seated';

export interface RelationCheck {
  type: RelationType;
  familyA: { familyId: string; name: string; tables: string[] };
  familyB: { familyId: string; name: string; tables: string[] };
  status: RelationStatus;
  /** Shortest distance between the two families' tables, in hall units (0 = same table). null if one is not seated. */
  distance: number | null;
  message: string;
}

export interface CheckReport {
  /** 0-100. 100 = every rule held. */
  score: number;
  /** True when no hard rule is broken. */
  valid: boolean;
  /** 0-100: share of relations held (partly counts half). 100 when there are no relations. */
  relationScore: number;
  summary: {
    familiesComing: number;
    peopleComing: number;
    seated: number;
    unseated: number;
    tablesUsed: number;
    hardViolations: number;
    softViolations: number;
    relations: { total: number; held: number; partly: number; broken: number; notSeated: number };
  };
  relations: RelationCheck[];
  violations: Violation[];
}

/** Tables whose centres are closer than this (hall units) are neighbours. The solver (lambda/solver/solver.py) uses the same value on the same stored hall. */
export const NEIGHBOUR_DISTANCE = 130;
/** Hall units per metre in hall-layout.json (the hall is about 25 m wide). */
export const UNITS_PER_METRE = 22.4;
/** warmth <= this is a cold (window) table. */
export const COLD_MAX = 1;
/** Close families should sit in rows with rowIndex <= this (A, B, C). */
export const CLOSE_MAX_ROW = 2;

/**
 * Points taken off per problem. Hard rules cost the most; the soft ones follow the organiser's order:
 * close families in front > front rows filled first > enemies apart > together > elders warm > one side per table.
 * Wheelchairs have no door rule.
 */
export const PENALTY = {
  hard: 25,
  unseated: 6,
  closeFar: 8,
  emptyFront: 5,
  apart: 4,
  togetherBroken: 3,
  togetherPartly: 1,
  elderCold: 2,
  splitRatio: 2,
  mixedSide: 1,
} as const;

const unitsOf = (p: { wheelchair: boolean }) => (p.wheelchair ? 2 : 1);

export function checkPlan(input: CheckInput): CheckReport {
  const { hall } = input;
  const tableById = new Map(hall.tables.map((t) => [t.tableId, t]));
  const rowIndex = new Map(hall.rows.map((r, i) => [r.label, i]));
  const famById = new Map(input.families.map((f) => [f.familyId, f]));
  const coming = (familyId: string) => (famById.get(familyId)?.rsvp ?? 'yes') === 'yes';
  const personById = new Map(input.people.map((p) => [p.personId, p]));
  const violations: Violation[] = [];

  const add = (v: Omit<Violation, 'penalty' | 'familyIds' | 'personIds' | 'tables'> & Partial<Violation>) =>
    violations.push({
      penalty: v.kind === 'hard' ? PENALTY.hard : 0,
      familyIds: [],
      personIds: [],
      tables: [],
      ...v,
    });

  const dist = (a: HallTable, b: HallTable) => Math.hypot(a.x - b.x, a.y - b.y);
  const familyName = (id: string) => famById.get(id)?.name ?? '(unknown family)';

  // ---------- Place everyone, checking the seats themselves ----------
  /** table -> seat number -> personId */
  const occupied = new Map<string, Map<number, string>>();
  /** familyId -> table -> seat units */
  const famTables = new Map<string, Map<string, number>>();
  /** table -> units used */
  const tableUnits = new Map<string, number>();
  const seated = new Set<string>();

  for (const [personId, ref] of Object.entries(input.seats)) {
    const person = personById.get(personId);
    if (!person) {
      add({ rule: 'SEAT', kind: 'hard', code: 'unknown-person', message: `Seat ${ref.table}-S${ref.seat} is given to someone who is not in this marriage (${personId})`, personIds: [personId], tables: [ref.table] });
      continue;
    }
    const table = tableById.get(ref?.table);
    const units = unitsOf(person);
    if (!table) {
      add({ rule: 'SEAT', kind: 'hard', code: 'unknown-table', message: `${person.name} is at table ${ref?.table}, which is not in the hall`, familyIds: [person.familyId], personIds: [personId] });
      continue;
    }
    if (!Number.isInteger(ref.seat) || ref.seat < 1 || ref.seat + units - 1 > table.capacity) {
      add({ rule: 'SEAT', kind: 'hard', code: 'bad-seat', message: `${person.name} has seat ${ref.seat} at ${table.tableId}, which does not exist${units === 2 ? ' (a wheelchair needs this seat and the next one)' : ''}`, familyIds: [person.familyId], personIds: [personId], tables: [table.tableId] });
      continue;
    }
    if (!coming(person.familyId)) {
      add({ rule: 'R1', kind: 'hard', code: 'not-coming-seated', message: `${person.name} is seated, but ${familyName(person.familyId)} said they are not coming`, familyIds: [person.familyId], personIds: [personId], tables: [table.tableId] });
    }

    const seatsHere = occupied.get(table.tableId) ?? new Map<number, string>();
    occupied.set(table.tableId, seatsHere);
    for (let k = 0; k < units; k++) {
      const n = ref.seat + k;
      const other = seatsHere.get(n);
      if (other) {
        add({ rule: 'SEAT', kind: 'hard', code: 'seat-taken', message: `${table.tableId}-S${String(n).padStart(2, '0')} is given to both ${personById.get(other)?.name ?? other} and ${person.name}`, personIds: [other, personId], tables: [table.tableId] });
      } else {
        seatsHere.set(n, personId);
      }
    }

    seated.add(personId);
    tableUnits.set(table.tableId, (tableUnits.get(table.tableId) ?? 0) + units);
    const ft = famTables.get(person.familyId) ?? new Map<string, number>();
    ft.set(table.tableId, (ft.get(table.tableId) ?? 0) + units);
    famTables.set(person.familyId, ft);
  }

  // ---------- R2 capacity ----------
  for (const [tableId, units] of tableUnits) {
    const cap = tableById.get(tableId)!.capacity;
    if (units > cap) add({ rule: 'R2', kind: 'hard', code: 'over-capacity', message: `${tableId} has ${units} seat units but only ${cap} seats`, tables: [tableId] });
  }

  // ---------- Per family: R16, R4, R5, R9, R10, R12 ----------
  const comingPeople = input.people.filter((p) => coming(p.familyId));
  const comingFamilies = input.families.filter((f) => coming(f.familyId));
  const peopleByFam = new Map<string, typeof input.people>();
  for (const p of comingPeople) peopleByFam.set(p.familyId, [...(peopleByFam.get(p.familyId) ?? []), p]);

  for (const [familyId, members] of peopleByFam) {
    const name = familyName(familyId);
    const unseatedPeople = members.filter((p) => !seated.has(p.personId));
    if (unseatedPeople.length > 0) {
      add({ rule: 'R16', kind: 'soft', code: 'unseated', message: `${unseatedPeople.length} of ${name} ${unseatedPeople.length === 1 ? 'has' : 'have'} no seat`, penalty: PENALTY.unseated * unseatedPeople.length, familyIds: [familyId], personIds: unseatedPeople.map((p) => p.personId) });
    }

    const need = members.reduce((n, p) => n + unitsOf(p), 0);
    const ft = famTables.get(familyId) ?? new Map<string, number>();
    const used = [...ft.keys()];
    if (need <= 10 && used.length > 1) {
      add({ rule: 'R4', kind: 'hard', code: 'small-family-split', message: `${name} (${need} seats) should be at one table but is split over ${used.join(', ')}`, familyIds: [familyId], tables: used });
    } else if (need > 10 && used.length > 1) {
      const far: string[] = [];
      for (let i = 0; i < used.length; i++) {
        for (let j = i + 1; j < used.length; j++) {
          if (dist(tableById.get(used[i]!)!, tableById.get(used[j]!)!) >= NEIGHBOUR_DISTANCE) far.push(`${used[i]}-${used[j]}`);
        }
      }
      if (used.length === 2 && far.length > 0) {
        add({ rule: 'R5', kind: 'hard', code: 'large-family-far', message: `${name} is split over ${used.join(' and ')}, which are not next to each other`, familyIds: [familyId], tables: used });
      } else if (used.length > 2 && far.length > 0) {
        add({ rule: 'R5', kind: 'soft', code: 'large-family-spread', message: `${name} is spread over ${used.join(', ')}; some of these tables are not next to each other`, penalty: PENALTY.splitRatio, familyIds: [familyId], tables: used });
      }
      const minPart = Math.floor(0.4 * need);
      const small = [...ft.entries()].filter(([, n]) => n < minPart);
      if (used.length === 2 && small.length > 0) {
        add({ rule: 'R5', kind: 'soft', code: 'split-ratio', message: `${name} is split ${[...ft.values()].join(' / ')}; each part should be at least ${minPart} (about 60 / 40)`, penalty: PENALTY.splitRatio, familyIds: [familyId], tables: used });
      }
    }

    for (const p of members) {
      const ref = input.seats[p.personId];
      const table = ref && seated.has(p.personId) ? tableById.get(ref.table) : undefined;
      if (!table) continue;
      if (p.elder) {
        const familyHere = (ft.get(table.tableId) ?? 0) - unitsOf(p);
        if (need > unitsOf(p) && familyHere < 1) {
          add({ rule: 'R9', kind: 'hard', code: 'elder-alone', message: `${p.name} (elder) is at ${table.tableId} with nobody from ${name}`, familyIds: [familyId], personIds: [p.personId], tables: [table.tableId] });
        }
        if (table.warmth <= COLD_MAX) {
          add({ rule: 'R10', kind: 'soft', code: 'elder-cold', message: `${p.name} (elder) is at ${table.tableId}, a cold table by the windows`, penalty: PENALTY.elderCold, familyIds: [familyId], personIds: [p.personId], tables: [table.tableId] });
        }
      }
    }

    const fam = famById.get(familyId);
    if (fam?.close) {
      const far = used.filter((t) => (rowIndex.get(tableById.get(t)!.row) ?? 0) > CLOSE_MAX_ROW);
      if (far.length > 0) add({ rule: 'R12', kind: 'soft', code: 'close-far', message: `${name} is a close family but sits at ${far.join(', ')}, far from the stage`, penalty: PENALTY.closeFar, familyIds: [familyId], tables: far });
    }
  }

  // ---------- R13: a shared table holds families of one side ----------
  const sidesAt = new Map<string, Map<string, string[]>>();
  for (const [familyId, ft] of famTables) {
    const side = famById.get(familyId)?.side;
    if (side !== 'bride' && side !== 'groom') continue;
    for (const t of ft.keys()) {
      const at = sidesAt.get(t) ?? new Map<string, string[]>();
      at.set(side, [...(at.get(side) ?? []), familyId]);
      sidesAt.set(t, at);
    }
  }
  for (const [t, at] of sidesAt) {
    if (at.size < 2) continue;
    const ids = [...at.values()].flat();
    add({ rule: 'R13', kind: 'soft', code: 'mixed-side', message: `${t} mixes the bride's side (${(at.get('bride') ?? []).map(familyName).join(', ')}) and the groom's side (${(at.get('groom') ?? []).map(familyName).join(', ')})`, penalty: PENALTY.mixedSide, familyIds: ids, tables: [t] });
  }

  // ---------- R17: the front rows fill first ----------
  const rowOf = (t: HallTable) => rowIndex.get(t.row) ?? 0;
  const lastRow = Math.max(-1, ...[...tableUnits.keys()].map((t) => rowOf(tableById.get(t)!)));
  const emptyFront = hall.tables.filter((t) => rowOf(t) < lastRow && !tableUnits.has(t.tableId)).map((t) => t.tableId);
  if (emptyFront.length > 0) {
    add({ rule: 'R17', kind: 'soft', code: 'empty-front', message: `${emptyFront.length === 1 ? 'Table' : 'Tables'} ${emptyFront.join(', ')} ${emptyFront.length === 1 ? 'is' : 'are'} empty while people sit further back`, penalty: PENALTY.emptyFront * emptyFront.length, tables: emptyFront });
  }

  // ---------- Relations: R6, R7, R8 ----------
  const relations: RelationCheck[] = [];
  for (const r of input.relations) {
    if (!coming(r.familyA) || !coming(r.familyB) || !famById.has(r.familyA) || !famById.has(r.familyB)) continue;
    const ta = [...(famTables.get(r.familyA)?.keys() ?? [])];
    const tb = [...(famTables.get(r.familyB)?.keys() ?? [])];
    const a = { familyId: r.familyA, name: familyName(r.familyA), tables: ta };
    const b = { familyId: r.familyB, name: familyName(r.familyB), tables: tb };
    const ids = [r.familyA, r.familyB];
    const both = `${a.name} and ${b.name}`;

    if (ta.length === 0 || tb.length === 0) {
      relations.push({ type: r.type, familyA: a, familyB: b, status: 'not-seated', distance: null, message: `Cannot check ${both}: one of them has no seat` });
      continue;
    }
    let d = Infinity;
    for (const x of ta) for (const y of tb) d = Math.min(d, dist(tableById.get(x)!, tableById.get(y)!));
    const distance = Math.round(d);
    const shared = ta.filter((t) => tb.includes(t));

    if (r.type === 'dislike') {
      if (shared.length > 0) {
        add({ rule: 'R6', kind: 'hard', code: 'dislike-same-table', message: `${both} dislike each other but both sit at ${shared.join(', ')}`, familyIds: ids, tables: shared });
        relations.push({ type: r.type, familyA: a, familyB: b, status: 'broken', distance, message: `Broken: both at ${shared.join(', ')}` });
      } else if (d < NEIGHBOUR_DISTANCE) {
        add({ rule: 'R7', kind: 'soft', code: 'dislike-neighbours', message: `${both} dislike each other and sit at neighbouring tables`, penalty: PENALTY.apart, familyIds: ids, tables: [...ta, ...tb] });
        relations.push({ type: r.type, familyA: a, familyB: b, status: 'partly', distance, message: 'Partly held: different tables, but next to each other' });
      } else {
        relations.push({ type: r.type, familyA: a, familyB: b, status: 'held', distance, message: 'Held: apart, not at neighbouring tables' });
      }
    } else {
      if (shared.length > 0) {
        relations.push({ type: r.type, familyA: a, familyB: b, status: 'held', distance, message: `Held: together at ${shared.join(', ')}` });
      } else if (d < NEIGHBOUR_DISTANCE) {
        add({ rule: 'R8', kind: 'soft', code: 'together-neighbours', message: `${both} should sit together; they are at neighbouring tables`, penalty: PENALTY.togetherPartly, familyIds: ids, tables: [...ta, ...tb] });
        relations.push({ type: r.type, familyA: a, familyB: b, status: 'partly', distance, message: 'Partly held: neighbouring tables, not the same one' });
      } else {
        add({ rule: 'R8', kind: 'soft', code: 'together-apart', message: `${both} should sit together but are far apart`, penalty: PENALTY.togetherBroken, familyIds: ids, tables: [...ta, ...tb] });
        relations.push({ type: r.type, familyA: a, familyB: b, status: 'broken', distance, message: 'Broken: far apart' });
      }
    }
  }

  // ---------- Score ----------
  const count = (s: RelationStatus) => relations.filter((r) => r.status === s).length;
  const rel = { total: relations.length, held: count('held'), partly: count('partly'), broken: count('broken'), notSeated: count('not-seated') };
  const totalPenalty = violations.reduce((n, v) => n + v.penalty, 0);
  const hard = violations.filter((v) => v.kind === 'hard').length;

  return {
    score: Math.max(0, Math.min(100, 100 - totalPenalty)),
    valid: hard === 0,
    relationScore: rel.total === 0 ? 100 : Math.round(((rel.held + rel.partly / 2) / rel.total) * 100),
    summary: {
      familiesComing: comingFamilies.length,
      peopleComing: comingPeople.length,
      seated: comingPeople.filter((p) => seated.has(p.personId)).length,
      unseated: comingPeople.filter((p) => !seated.has(p.personId)).length,
      tablesUsed: tableUnits.size,
      hardViolations: hard,
      softViolations: violations.length - hard,
      relations: rel,
    },
    relations,
    violations: violations.sort((x, y) => (x.kind === y.kind ? y.penalty - x.penalty : x.kind === 'hard' ? -1 : 1)),
  };
}
