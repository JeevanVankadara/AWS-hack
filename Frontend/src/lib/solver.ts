import {
  HALL,
  NEIGHBOUR_DISTANCE,
  TABLES,
  doorLabel,
  getTable,
  tableDistance,
  type HallTable,
} from "./hall";
import type { Family, Person, Problem, Relation, SeatRef } from "./types";

export interface SolveInput {
  families: Family[];
  people: Person[];
  relations: Relation[];
  previous?: Record<string, SeatRef> | undefined;
  mode: "adjust" | "fresh";
}

export interface SolveResult {
  seats: Record<string, SeatRef>;
  reasons: Record<string, string[]>;
  problems: Problem[];
  confidence: number;
  movedIds: string[];
}

/** A wheelchair needs extra room, so it takes two seat spaces. */
export function seatsFor(p: Pick<Person, "wheelchair">): number {
  return p.wheelchair ? 2 : 1;
}

export function seatsNeeded(people: Array<Pick<Person, "wheelchair">>): number {
  return people.reduce((n, p) => n + seatsFor(p), 0);
}

const COLD_MAX = 1; // warmth 0-1 counts as a cold table
const DOOR_FAR_METRES = 7;

export function solveSeating(input: SolveInput): SolveResult {
  const { relations, previous, mode } = input;
  const coming = input.families.filter((f) => f.rsvp === "yes");
  const famById = new Map(coming.map((f) => [f.familyId, f]));
  const peopleByFam = new Map<string, Person[]>();
  for (const p of input.people) {
    if (!famById.has(p.familyId)) continue;
    const list = peopleByFam.get(p.familyId) ?? [];
    list.push(p);
    peopleByFam.set(p.familyId, list);
  }

  const dislikes = new Map<string, string[]>();
  const togethers = new Map<string, string[]>();
  for (const r of relations) {
    if (!famById.has(r.a) || !famById.has(r.b)) continue;
    const map = r.type === "dislike" ? dislikes : togethers;
    map.set(r.a, [...(map.get(r.a) ?? []), r.b]);
    map.set(r.b, [...(map.get(r.b) ?? []), r.a]);
  }

  const occ = new Map<string, Array<string | null>>();
  for (const t of TABLES) occ.set(t.id, Array<string | null>(HALL.seatsPerTable).fill(null));
  const famTables = new Map<string, string[]>();
  const tableFams = new Map<string, Set<string>>();
  const seats: Record<string, SeatRef> = {};
  const unseated = new Map<string, number>();

  const prevTables = new Map<string, Set<string>>();
  if (previous) {
    for (const p of input.people) {
      const ref = previous[p.personId];
      if (!ref) continue;
      const set = prevTables.get(p.familyId) ?? new Set<string>();
      set.add(ref.table);
      prevTables.set(p.familyId, set);
    }
  }

  const slots = (id: string) => occ.get(id) ?? [];
  const freeCount = (id: string) => slots(id).filter((s) => s === null).length;

  function findSeat(tableId: string, p: Person): number | null {
    const s = slots(tableId);
    const width = seatsFor(p);
    const fits = (i: number) => {
      for (let k = 0; k < width; k++) if (i + k >= s.length || s[i + k] !== null) return false;
      return true;
    };
    const prev = previous?.[p.personId];
    if (mode === "adjust" && prev && prev.table === tableId && fits(prev.seat - 1)) {
      return prev.seat - 1;
    }
    for (let i = 0; i < s.length; i++) if (fits(i)) return i;
    return null;
  }

  function capacityFor(tableId: string, group: Person[]): number {
    // How many of the group (in order) fit at this table.
    const s = [...slots(tableId)];
    let placed = 0;
    for (const p of group) {
      const width = seatsFor(p);
      let at = -1;
      for (let i = 0; i < s.length; i++) {
        let ok = true;
        for (let k = 0; k < width; k++) if (i + k >= s.length || s[i + k] !== null) ok = false;
        if (ok) {
          at = i;
          break;
        }
      }
      if (at < 0) continue;
      for (let k = 0; k < width; k++) s[at + k] = p.personId;
      placed++;
    }
    return placed;
  }

  function minDist(t: HallTable, famIds: string[]): number | null {
    let best: number | null = null;
    for (const id of famIds) {
      for (const tid of famTables.get(id) ?? []) {
        const other = getTable(tid);
        if (!other) continue;
        const d = tableDistance(t, other);
        if (best === null || d < best) best = d;
      }
    }
    return best;
  }

  function score(t: HallTable, fam: Family, group: Person[], whole: boolean): number {
    let s = 0;
    const hasWheel = group.some((p) => p.wheelchair);
    const hasElder = group.some((p) => p.elder);
    if (hasWheel) s -= t.doorDistance * 12;
    if (hasElder) s += t.warmth * 16;
    if (fam.close) s -= t.rowIndex * 10;
    else s += t.rowIndex * 1.5;

    const present = tableFams.get(t.id) ?? new Set<string>();
    for (const d of dislikes.get(fam.familyId) ?? []) {
      if (present.has(d)) s -= 5000;
    }
    const dd = minDist(t, dislikes.get(fam.familyId) ?? []);
    if (dd !== null) {
      s += (Math.min(dd, 500) / 500) * 45;
      if (dd < NEIGHBOUR_DISTANCE) s -= 80;
    }
    const td = minDist(t, togethers.get(fam.familyId) ?? []);
    // Sharing a table only helps when the whole family fits there.
    if (td !== null) s += td === 0 ? (whole ? 60 : 0) : -td / 8;

    if (fam.side === "bride") s -= (t.x / HALL.width) * 6;
    if (fam.side === "groom") s += (t.x / HALL.width) * 6;

    if (mode === "adjust" && prevTables.get(fam.familyId)?.has(t.id)) s += 600;

    const own = famTables.get(fam.familyId) ?? [];
    const first = own[0] ? getTable(own[0]) : undefined;
    if (first && first.id !== t.id) s -= tableDistance(t, first) / 3;

    s += whole ? 80 : 0;
    if (freeCount(t.id) < HALL.seatsPerTable) s += 4;
    return s;
  }

  const order = [...coming].sort((a, b) => {
    const pri = (f: Family) => {
      const ps = peopleByFam.get(f.familyId) ?? [];
      return (
        (ps.some((p) => p.wheelchair) ? 8 : 0) +
        (ps.some((p) => p.elder) ? 4 : 0) +
        (f.close ? 2 : 0) +
        ((dislikes.get(f.familyId) ?? []).length ? 1 : 0)
      );
    };
    const d = pri(b) - pri(a);
    if (d !== 0) return d;
    const size =
      (peopleByFam.get(b.familyId) ?? []).length - (peopleByFam.get(a.familyId) ?? []).length;
    return size !== 0 ? size : a.name.localeCompare(b.name);
  });

  for (const fam of order) {
    const rank = (p: Person) => (p.wheelchair ? 0 : p.elder ? 1 : 2);
    let remaining = [...(peopleByFam.get(fam.familyId) ?? [])].sort((a, b) => rank(a) - rank(b));
    while (remaining.length > 0) {
      let best: HallTable | null = null;
      let bestScore = -Infinity;
      for (const t of TABLES) {
        const cap = capacityFor(t.id, remaining);
        if (cap === 0) continue;
        const sc = score(t, fam, remaining, cap === remaining.length);
        if (sc > bestScore) {
          bestScore = sc;
          best = t;
        }
      }
      if (!best) {
        unseated.set(fam.familyId, remaining.length);
        break;
      }
      const chosen: HallTable = best;
      const left: Person[] = [];
      for (const p of remaining) {
        const at = findSeat(chosen.id, p);
        if (at === null) {
          left.push(p);
          continue;
        }
        const s = slots(chosen.id);
        for (let k = 0; k < seatsFor(p); k++) s[at + k] = p.personId;
        seats[p.personId] = { table: chosen.id, seat: at + 1 };
      }
      const own = famTables.get(fam.familyId) ?? [];
      if (!own.includes(chosen.id)) own.push(chosen.id);
      famTables.set(fam.familyId, own);
      const set = tableFams.get(chosen.id) ?? new Set<string>();
      set.add(fam.familyId);
      tableFams.set(chosen.id, set);
      remaining = left;
    }
  }

  // ---- explain the plan -------------------------------------------------
  const reasons: Record<string, string[]> = {};
  const problems: Problem[] = [];
  const seenPair = new Set<string>();
  const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

  for (const fam of coming) {
    const ps = peopleByFam.get(fam.familyId) ?? [];
    const own = famTables.get(fam.familyId) ?? [];
    const list: string[] = [];
    if (ps.length === 0) continue;

    const elders = ps.filter((p) => p.elder);
    const coldElders = elders.filter((p) => {
      const t = getTable(seats[p.personId]?.table ?? "");
      return t ? t.warmth <= COLD_MAX : false;
    });
    if (elders.length > 0 && coldElders.length === 0 && own.length > 0) {
      list.push(elders.length > 1 ? "Elders kept at a warm table" : "Elder kept at a warm table");
    }
    for (const p of coldElders) {
      const tid = seats[p.personId]?.table ?? null;
      problems.push({
        id: `elder-${p.personId}`,
        kind: "elder-cold",
        text: `Elder at a cold table — no warm seats left (${p.name}, ${fam.name} family)`,
        table: tid,
        familyId: fam.familyId,
      });
    }

    for (const p of ps.filter((x) => x.wheelchair)) {
      const t = getTable(seats[p.personId]?.table ?? "");
      if (!t) continue;
      if (t.doorDistance <= DOOR_FAR_METRES) {
        const text = `Near the ${doorLabel(t.doorId)} for wheelchair access`;
        if (!list.includes(text)) list.push(text);
      } else {
        problems.push({
          id: `wheel-${p.personId}`,
          kind: "wheelchair-far",
          text: `Wheelchair user ${t.doorDistance} m from the nearest door (${p.name}, ${fam.name} family)`,
          table: t.id,
          familyId: fam.familyId,
        });
      }
    }

    const firstTable = own[0] ? getTable(own[0]) : undefined;
    if (fam.close && firstTable && firstTable.rowIndex <= 1) {
      list.push("Close family, seated near the stage");
    }

    for (const otherId of dislikes.get(fam.familyId) ?? []) {
      const other = famById.get(otherId);
      const otherTables = famTables.get(otherId) ?? [];
      if (!other || own.length === 0 || otherTables.length === 0) continue;
      let d = Infinity;
      for (const a of own)
        for (const b of otherTables) {
          const ta = getTable(a);
          const tb = getTable(b);
          if (ta && tb) d = Math.min(d, tableDistance(ta, tb));
        }
      if (d >= NEIGHBOUR_DISTANCE) {
        list.push(`Kept away from the ${other.name} family`);
      } else {
        const key = pairKey(fam.familyId, otherId);
        if (!seenPair.has(key)) {
          seenPair.add(key);
          problems.push({
            id: `apart-${key}`,
            kind: "apart",
            text:
              d === 0
                ? `${fam.name} and ${other.name} families share a table but should be kept apart`
                : `${fam.name} and ${other.name} families are at neighbouring tables but should be far apart`,
            table: own[0] ?? null,
            familyId: fam.familyId,
          });
        }
      }
    }

    for (const otherId of togethers.get(fam.familyId) ?? []) {
      const other = famById.get(otherId);
      const otherTables = famTables.get(otherId) ?? [];
      if (!other || own.length === 0 || otherTables.length === 0) continue;
      let d = Infinity;
      for (const a of own)
        for (const b of otherTables) {
          const ta = getTable(a);
          const tb = getTable(b);
          if (ta && tb) d = Math.min(d, tableDistance(ta, tb));
        }
      if (d === 0) list.push(`Seated at the same table as the ${other.name} family`);
      else if (d < NEIGHBOUR_DISTANCE) list.push(`Seated next to the ${other.name} family`);
      else {
        const key = pairKey(fam.familyId, otherId);
        if (!seenPair.has(key)) {
          seenPair.add(key);
          problems.push({
            id: `together-${key}`,
            kind: "together",
            text: `${fam.name} and ${other.name} families could not be seated together — no room nearby`,
            table: own[0] ?? null,
            familyId: fam.familyId,
          });
        }
      }
    }

    if (own.length > 1) {
      list.push(`Split over ${own.join(" and ")} — no single table had enough free seats`);
      if (seatsNeeded(ps) <= HALL.seatsPerTable) {
        problems.push({
          id: `split-${fam.familyId}`,
          kind: "split",
          text: `${fam.name} family is split over ${own.join(" and ")}`,
          table: own[0] ?? null,
          familyId: fam.familyId,
        });
      }
    }
    if (mode === "adjust" && own.length > 0 && own.every((t) => prevTables.get(fam.familyId)?.has(t))) {
      list.push("Kept at the same table as the previous plan");
    }
    const missing = unseated.get(fam.familyId);
    if (missing) {
      problems.push({
        id: `unseated-${fam.familyId}`,
        kind: "unseated",
        text: `${missing} ${missing === 1 ? "person" : "people"} from the ${fam.name} family could not be seated — the hall is full`,
        table: null,
        familyId: fam.familyId,
      });
    }
    if (list.length === 0) list.push("Seated together as one family where space allowed");
    reasons[fam.familyId] = list;
  }

  const weight: Record<Problem["kind"], number> = {
    "elder-cold": 4,
    "wheelchair-far": 5,
    apart: 10,
    together: 3,
    split: 2,
    unseated: 6,
  };
  const penalty = problems.reduce((n, p) => n + weight[p.kind], 0);
  const confidence = Math.max(35, Math.min(98, 98 - penalty));

  const movedIds: string[] = [];
  if (previous) {
    for (const [pid, ref] of Object.entries(seats)) {
      const before = previous[pid];
      if (before && (before.table !== ref.table || before.seat !== ref.seat)) movedIds.push(pid);
    }
  }

  return { seats, reasons, problems, confidence, movedIds };
}
