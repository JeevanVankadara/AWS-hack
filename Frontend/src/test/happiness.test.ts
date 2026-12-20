import { describe, expect, it } from "vitest";

import { planHappiness } from "@/lib/happiness";
import type { Family, Person, Plan, ProblemKind, Relation } from "@/lib/types";

const family = (familyId: string, extra: Partial<Family> = {}): Family => ({
  familyId, marriageId: "m", name: familyId, side: null, rsvp: "yes", joinCode: "", close: false,
  joined: true, headName: null, headPersonId: null, createdAt: "", updatedAt: "", ...extra,
});
const person = (personId: string, familyId: string, extra: Partial<Person> = {}): Person => ({
  personId, familyId, name: personId, elder: false, wheelchair: false, hasAccount: false, createdAt: "", updatedAt: "", ...extra,
});
const plan = (tables: Record<string, string>, problems: Array<[ProblemKind, string]> = []): Plan => ({
  version: 1, status: "draft", mode: "fresh", createdAt: "", reasons: {}, confidence: 0, movedIds: [],
  seats: Object.fromEntries(Object.entries(tables).map(([id, table], i) => [id, { table, seat: i + 1 }])),
  problems: problems.map(([kind, id]) => ({ id, kind, text: "", table: null, familyId: "" })),
});
const dislike: Relation = { marriageId: "m", a: "B", b: "A", type: "dislike", note: "" };

describe("happiness", () => {
  it("is 100 when every wish is met", () => {
    const h = planHappiness(plan({ a: "T03" }), [family("A", { close: true })], [person("a", "A", { elder: true })], []);
    expect(h?.score).toBe(100);
  });

  it("drops by the weight of the wish that is not met, for both families of a pair", () => {
    const families = [family("A"), family("B")];
    const people = [person("a", "A"), person("b", "B")];
    const seats = { a: "T01", b: "T02" };
    expect(planHappiness(plan(seats), families, people, [dislike])?.score).toBe(100);
    const h = planHappiness(plan(seats, [["apart", "apart-A|B"]]), families, people, [dislike]);
    expect(h?.families.get("A")).toBe(67); // 8 of 12
    expect(h?.families.get("B")).toBe(67);
  });

  it("has no door wish for wheelchair users, like the solver", () => {
    const people = [person("a", "A", { wheelchair: true }), person("b", "B")];
    const families = [family("A"), family("B")];
    const h = planHappiness(plan({ a: "T01", b: "T01" }, [["split", "split-A"]]), families, people, []);
    expect(h?.families.get("A")).toBe(75); // 6 of 8, as for anyone else
  });

  it("is 0 for a family without seats, and averages over people, not families", () => {
    const people = [person("a1", "A"), person("a2", "A"), person("a3", "A"), person("b", "B")];
    const h = planHappiness(plan({ a1: "T01", a2: "T01", a3: "T01" }), [family("A"), family("B")], people, []);
    expect(h?.families.get("B")).toBe(0);
    expect(h?.score).toBe(75);
  });

  it("counts a close family far from the stage, and ignores families not coming", () => {
    const families = [family("A", { close: true }), family("B", { rsvp: "no" })];
    const h = planHappiness(plan({ a: "T40" }), families, [person("a", "A"), person("b", "B")], [dislike]);
    expect(h?.score).toBe(50); // 8 of 16
    expect(h?.families.has("B")).toBe(false);
    expect(planHappiness(plan({}), [families[1]!], [], [])).toBeNull();
  });
});
