import { describe, expect, it } from "vitest";

import { TABLES, TOTAL_SEATS, getTable, seatCode, tableDistance, NEIGHBOUR_DISTANCE } from "@/lib/hall";
import { seatsNeeded, solveSeating } from "@/lib/solver";
import type { Family, Person, Relation } from "@/lib/types";

function family(id: string, extra: Partial<Family> = {}): Family {
  return {
    familyId: id, marriageId: "m", name: id, side: null, rsvp: "yes", joinCode: id, close: false,
    joined: true, headName: "u", headPersonId: null, createdAt: "", updatedAt: "", ...extra,
  };
}

function person(id: string, familyId: string, extra: Partial<Person> = {}): Person {
  return { personId: id, familyId, name: id, elder: false, wheelchair: false, hasAccount: false, createdAt: "", updatedAt: "", ...extra };
}

function crowd(familyId: string, n: number): Person[] {
  return Array.from({ length: n }, (_, i) => person(`${familyId}-${i}`, familyId));
}

describe("the hall", () => {
  it("has 40 tables and 400 seats: 30 round and 10 rectangle", () => {
    expect(TABLES).toHaveLength(40);
    expect(TOTAL_SEATS).toBe(400);
    expect(TABLES.filter((t) => t.shape === "round")).toHaveLength(30);
    expect(TABLES.filter((t) => t.shape === "rect")).toHaveLength(10);
    expect(TABLES[0]?.id).toBe("T01");
    expect(TABLES[39]?.id).toBe("T40");
  });

  it("writes seat codes as T14-S06", () => {
    expect(seatCode("T14", 6)).toBe("T14-S06");
  });

  it("makes window-wall tables the coldest and centre tables the warmest", () => {
    expect(getTable("T01")?.warmth).toBe(0);
    expect(getTable("T06")?.warmth).toBe(0);
    expect(getTable("T09")?.warmth).toBe(4);
  });
});

describe("seating rules", () => {
  it("counts a wheelchair user as 2 seats", () => {
    expect(seatsNeeded([{ wheelchair: true }, { wheelchair: false }])).toBe(3);
  });

  it("never seats families who dislike each other at the same or a neighbouring table", () => {
    const families = [family("A"), family("B")];
    const people = [...crowd("A", 4), ...crowd("B", 4)];
    const relations: Relation[] = [{ marriageId: "m", a: "A", b: "B", type: "dislike", note: "" }];
    const r = solveSeating({ families, people, relations, mode: "fresh" });
    const ta = getTable(r.seats["A-0"]?.table ?? "");
    const tb = getTable(r.seats["B-0"]?.table ?? "");
    expect(ta && tb).toBeTruthy();
    if (ta && tb) expect(tableDistance(ta, tb)).toBeGreaterThanOrEqual(NEIGHBOUR_DISTANCE);
    expect(r.problems.filter((p) => p.kind === "apart")).toHaveLength(0);
  });

  it("seats families marked together at the same table when they fit", () => {
    const families = [family("A"), family("B")];
    const people = [...crowd("A", 4), ...crowd("B", 4)];
    const relations: Relation[] = [{ marriageId: "m", a: "A", b: "B", type: "together", note: "" }];
    const r = solveSeating({ families, people, relations, mode: "fresh" });
    expect(r.seats["A-0"]?.table).toBe(r.seats["B-0"]?.table);
  });

  it("keeps elders away from cold window tables", () => {
    const families = [family("A")];
    const people = [person("e", "A", { elder: true }), ...crowd("A", 3)];
    const r = solveSeating({ families, people, relations: [], mode: "fresh" });
    expect(getTable(r.seats["e"]?.table ?? "")?.warmth).toBeGreaterThanOrEqual(3);
  });

  it("seats wheelchair users in the row nearest the doors, taking two seat spaces", () => {
    const families = [family("A")];
    const people = [person("w", "A", { wheelchair: true }), person("x", "A")];
    const r = solveSeating({ families, people, relations: [], mode: "fresh" });
    expect(getTable(r.seats["w"]?.table ?? "")?.row).toBe("G");
    const w = r.seats["w"];
    const x = r.seats["x"];
    expect(w && x && w.table === x.table ? Math.abs(w.seat - x.seat) : 2).toBeGreaterThanOrEqual(2);
  });

  it("seats close family in the rows nearest the stage", () => {
    const families = [family("A", { close: true }), family("B")];
    const people = [...crowd("A", 5), ...crowd("B", 5)];
    const r = solveSeating({ families, people, relations: [], mode: "fresh" });
    expect(getTable(r.seats["A-0"]?.table ?? "")?.row).toBe("A");
  });

  it("leaves families who are not coming without seats", () => {
    const families = [family("A"), family("B", { rsvp: "no" })];
    const people = [...crowd("A", 2), ...crowd("B", 2)];
    const r = solveSeating({ families, people, relations: [], mode: "fresh" });
    expect(r.seats["B-0"]).toBeUndefined();
    expect(r.seats["A-0"]).toBeDefined();
  });

  it("in Adjust mode moves nobody when only a new family is added", () => {
    const families = [family("A"), family("B")];
    const people = [...crowd("A", 6), ...crowd("B", 6)];
    const first = solveSeating({ families, people, relations: [], mode: "fresh" });
    const r = solveSeating({
      families: [...families, family("C", { close: true })],
      people: [...people, ...crowd("C", 5)],
      relations: [],
      previous: first.seats,
      mode: "adjust",
    });
    expect(r.movedIds).toHaveLength(0);
    expect(r.seats["C-0"]).toBeDefined();
  });

  it("reports people who cannot be seated when the hall is full", () => {
    const families = Array.from({ length: 41 }, (_, i) => family(`F${i}`));
    const people = families.flatMap((f) => crowd(f.familyId, 10));
    const r = solveSeating({ families, people, relations: [], mode: "fresh" });
    expect(Object.keys(r.seats)).toHaveLength(400);
    expect(r.problems.some((p) => p.kind === "unseated")).toBe(true);
  });
});
