// The banquet hall is fixed and identical for every marriage: 40 tables, 400 seats.
export type TableShape = "round" | "rect";

export interface HallTable {
  id: string; // T01..T40
  row: string; // A..G
  rowIndex: number;
  col: number;
  shape: TableShape;
  x: number;
  y: number;
  warmth: number; // 0 (coldest, by the windows) .. 4 (warmest, centre)
  doorId: DoorId;
  doorDistance: number; // metres to the nearest door
}

export type DoorId = "left" | "centre" | "right";

export const HALL = {
  width: 1000,
  height: 800,
  stage: { x: 240, y: 18, w: 520, h: 58 },
  doors: [
    { id: "left" as DoorId, label: "left door", x: 200 },
    { id: "centre" as DoorId, label: "centre door", x: 500 },
    { id: "right" as DoorId, label: "right door", x: 800 },
  ],
  seatsPerTable: 10,
  unitsPerMetre: 40,
};

const ROWS: Array<{ row: string; count: number; shape: TableShape }> = [
  { row: "A", count: 6, shape: "round" },
  { row: "B", count: 5, shape: "rect" },
  { row: "C", count: 6, shape: "round" },
  { row: "D", count: 6, shape: "round" },
  { row: "E", count: 5, shape: "rect" },
  { row: "F", count: 6, shape: "round" },
  { row: "G", count: 6, shape: "round" },
];

/**
 * Warmth and door of every table, T01-T40, from the hall stored on the server (backend-aws/hall/hall-layout.json,
 * DynamoDB HALL#main). The solver and the rule checker use these, so the map shows the same values.
 * This map is drawn at its own scale; only these numbers have to match (see src/test/hall.test.ts).
 */
const STORED_WARMTH = [
  0, 2, 4, 4, 2, 0, 1, 3, 4, 3, 1, 0, 2, 4, 4, 2, 0, 0, 2, 4, 4, 2, 0, 1, 3, 4, 3, 1, 0, 2, 4, 4, 2, 0, 0, 2, 4, 4, 2, 0,
];
/** Metres to the nearest door, worked out as the server does it (22.4 layout units per metre). */
const STORED_DOOR_METRES = [
  22.0, 22.3, 22.1, 22.1, 22.3, 22.0, 18.9, 19.3, 18.8, 19.3, 18.9, 15.7, 16.1, 15.8, 15.8, 16.1, 15.7, 12.2, 12.7, 12.3,
  12.3, 12.7, 12.2, 9.2, 9.9, 9.0, 9.9, 9.2, 5.9, 6.9, 6.2, 6.2, 6.9, 5.9, 2.4, 4.3, 3.1, 3.1, 4.3, 2.4,
];

function buildTables(): HallTable[] {
  const out: HallTable[] = [];
  let n = 1;
  ROWS.forEach((r, rowIndex) => {
    const left = r.count === 6 ? 110 : 170;
    const span = HALL.width - left * 2;
    for (let col = 0; col < r.count; col++) {
      const x = left + (span * col) / (r.count - 1);
      const y = 160 + rowIndex * 90;
      let doorId: DoorId = "centre";
      let best = Infinity;
      for (const door of HALL.doors) {
        const dist = Math.hypot(door.x - x, HALL.height - y);
        if (dist < best) {
          best = dist;
          doorId = door.id;
        }
      }
      out.push({
        id: `T${String(n).padStart(2, "0")}`,
        row: r.row,
        rowIndex,
        col,
        shape: r.shape,
        x,
        y,
        warmth: STORED_WARMTH[n - 1] ?? 0,
        doorId,
        doorDistance: STORED_DOOR_METRES[n - 1] ?? 0,
      });
      n++;
    }
  });
  return out;
}

export const TABLES: HallTable[] = buildTables();
/** A wheelchair needs extra room, so it takes two seat spaces. */
export function seatsNeeded(people: Array<{ wheelchair: boolean }>): number {
  return people.reduce((n, p) => n + (p.wheelchair ? 2 : 1), 0);
}

export const TOTAL_SEATS = TABLES.length * HALL.seatsPerTable;

const BY_ID = new Map(TABLES.map((t) => [t.id, t]));
export function getTable(id: string): HallTable | undefined {
  return BY_ID.get(id);
}

export function seatCode(table: string, seat: number): string {
  return `${table}-S${String(seat).padStart(2, "0")}`;
}

/** Position of seat 1..10 around a table, in hall units. */
export function seatPosition(t: HallTable, seat: number): { x: number; y: number } {
  const i = seat - 1;
  if (t.shape === "round") {
    // Seat 1 is on the stage side; numbers run clockwise.
    const a = (-90 + i * 36) * (Math.PI / 180);
    return { x: t.x + Math.cos(a) * 39, y: t.y + Math.sin(a) * 39 };
  }
  // Rectangle: 1-5 on the stage side left to right, 6-10 on the back side right to left.
  if (i < 5) return { x: t.x - 36 + i * 18, y: t.y - 27 };
  return { x: t.x + 36 - (i - 5) * 18, y: t.y + 27 };
}

export const WARMTH_LABELS = ["Coldest", "Cool", "Mild", "Warm", "Warmest"];

export function doorLabel(id: DoorId): string {
  return HALL.doors.find((d) => d.id === id)?.label ?? "centre door";
}
