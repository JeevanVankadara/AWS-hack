import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { TABLES, TOTAL_SEATS, getTable, seatCode, seatsNeeded } from "@/lib/hall";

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

  it("counts a wheelchair user as 2 seats", () => {
    expect(seatsNeeded([{ wheelchair: true }, { wheelchair: false }])).toBe(3);
  });

  it("is the same hall the solver on the server uses", () => {
    // If this fails, copy TABLES into that file: warmth and door distances decide where people sit.
    const solverHall: unknown = JSON.parse(readFileSync("../backend-aws/lambda/solver/hall.json", "utf8"));
    expect(solverHall).toEqual(TABLES);
  });
});
