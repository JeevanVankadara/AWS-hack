/**
 * The one hall used by every marriage, stored as data (not a picture) so the app can draw it,
 * colour it and know which seat was tapped. Source of truth: backend-aws/hall/hall-layout.json,
 * written to DynamoDB by `npm run seed:hall`.
 *
 *   Hall meta   HALL#<hallId>  META            walls, stage, windows, doors, rows
 *   Hall table  HALL#<hallId>  TABLE#<tableId>  position, shape, capacity, warmth, seats
 *
 * One query on PK = HALL#<hallId> reads the whole hall.
 */

/** There is one venue, so there is one hall. */
export const HALL_ID = 'main';

export const hallKeys = {
  pk: (hallId: string) => `HALL#${hallId}`,
  metaSk: 'META',
  tableSk: (tableId: string) => `TABLE#${tableId}`,
  tablePrefix: 'TABLE#',
};

export interface HallSeat {
  /** For example T14-S06: table 14, seat 6. */
  seatId: string;
  /** 1-10. Round tables: clockwise from the seat facing the stage. Rectangles: 1-5 on the stage side left to right, 6-10 back. */
  number: number;
  x: number;
  y: number;
}

export interface HallTable {
  /** T01-T40, numbered row by row from the stage, left to right. */
  tableId: string;
  number: number;
  /** Row letter, A nearest the stage. */
  row: string;
  shape: 'round' | 'rectangle';
  /** Centre of the table. */
  x: number;
  y: number;
  radius?: number;
  width?: number;
  height?: number;
  capacity: number;
  /** 0 = coldest (next to the window walls) to 4 = warmest (middle of the hall). */
  warmth: number;
  seats: HallSeat[];
}

export interface HallLayout {
  hallId: string;
  name: string;
  units: string;
  width: number;
  height: number;
  walls: { x: number; y: number; width: number; height: number };
  stage: { x: number; y: number; width: number; height: number };
  windows: { wall: 'left' | 'right' | 'top' | 'bottom'; x?: number; y?: number; x1?: number; x2?: number; y1?: number; y2?: number }[];
  doors: { x: number; y: number; width: number }[];
  rows: { label: string; shape: 'round' | 'rectangle'; y: number }[];
  warmthScale: { min: number; max: number; meaning: string };
  tables: HallTable[];
}

type Meta = Omit<HallLayout, 'tables'>;

export interface HallMetaItem extends Meta {
  PK: string;
  SK: string;
  entity: 'HallMeta';
}

export interface HallTableItem extends HallTable {
  PK: string;
  SK: string;
  entity: 'HallTable';
  hallId: string;
}

/** Lists what is wrong with a layout; empty when it is fine. */
export function validateHallLayout(layout: HallLayout): string[] {
  const problems: string[] = [];
  const tableIds = new Set<string>();
  const seatIds = new Set<string>();
  const numbers = new Set<number>();
  const rows = new Set(layout.rows.map((r) => r.label));

  if (!layout.hallId) problems.push('hallId is missing');
  if (layout.tables.length === 0) problems.push('there are no tables');

  for (const t of layout.tables) {
    const at = `table ${t.tableId || '?'}`;
    if (!/^T\d{2}$/.test(t.tableId)) problems.push(`${at}: tableId must look like T01`);
    if (tableIds.has(t.tableId)) problems.push(`${at}: tableId is used twice`);
    tableIds.add(t.tableId);
    if (numbers.has(t.number)) problems.push(`${at}: number ${t.number} is used twice`);
    numbers.add(t.number);
    if (!rows.has(t.row)) problems.push(`${at}: row ${t.row} is not in rows`);
    if (t.shape !== 'round' && t.shape !== 'rectangle') problems.push(`${at}: shape must be round or rectangle`);
    if (!Number.isInteger(t.warmth) || t.warmth < layout.warmthScale.min || t.warmth > layout.warmthScale.max) {
      problems.push(`${at}: warmth must be a whole number from ${layout.warmthScale.min} to ${layout.warmthScale.max}`);
    }
    if (t.seats.length !== t.capacity) problems.push(`${at}: has ${t.seats.length} seats but capacity ${t.capacity}`);
    t.seats.forEach((s, i) => {
      if (s.number !== i + 1) problems.push(`${at}: seats must be numbered 1, 2, 3... in order`);
      if (s.seatId !== `${t.tableId}-S${String(s.number).padStart(2, '0')}`) problems.push(`${at}: seat ${s.number} has the wrong seatId ${s.seatId}`);
      if (seatIds.has(s.seatId)) problems.push(`${at}: seatId ${s.seatId} is used twice`);
      seatIds.add(s.seatId);
    });
  }
  return [...new Set(problems)];
}

/** Turns the layout file into DynamoDB items: one META item plus one item per table. */
export function toHallItems(layout: HallLayout): (HallMetaItem | HallTableItem)[] {
  const { tables, ...meta } = layout;
  const pk = hallKeys.pk(layout.hallId);
  return [
    { ...meta, PK: pk, SK: hallKeys.metaSk, entity: 'HallMeta' },
    ...tables.map((t): HallTableItem => ({ ...t, PK: pk, SK: hallKeys.tableSk(t.tableId), entity: 'HallTable', hallId: layout.hallId })),
  ];
}

/** Rebuilds the layout from the items of one hall partition, or undefined when the hall is not stored. */
export function fromHallItems(items: (HallMetaItem | HallTableItem)[]): HallLayout | undefined {
  const meta = items.find((i): i is HallMetaItem => i.entity === 'HallMeta');
  if (!meta) return undefined;
  const { PK: _pk, SK: _sk, entity: _e, ...rest } = meta;
  const tables = items
    .filter((i): i is HallTableItem => i.entity === 'HallTable')
    .map(({ PK: _p, SK: _s, entity: _en, hallId: _h, ...t }) => t)
    .sort((a, b) => a.number - b.number);
  return { ...rest, tables };
}
