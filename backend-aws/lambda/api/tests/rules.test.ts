import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { mockClient } from 'aws-sdk-client-mock';
import { DynamoDBDocumentClient, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { handler } from '../src/handlers/plans/check';
import { toHallItems, type HallLayout } from '../src/lib/hall';
import { checkPlan, type CheckInput, type SeatRef } from '../src/lib/rules';

const hall = JSON.parse(readFileSync(resolve(__dirname, '../../../hall/hall-layout.json'), 'utf8')) as HallLayout;

type Fam = CheckInput['families'][number];
type Per = CheckInput['people'][number];

const fam = (familyId: string, extra: Partial<Fam> = {}): Fam => ({ familyId, name: `Family ${familyId}`, side: null, rsvp: 'yes', close: false, ...extra });
const people = (familyId: string, n: number, extra: Partial<Per>[] = []): Per[] =>
  Array.from({ length: n }, (_, i) => ({ familyId, personId: `${familyId}-p${i + 1}`, name: `${familyId} ${i + 1}`, elder: false, wheelchair: false, ...extra[i] }));
/** Seats people one after another at a table, starting at seat `from`. */
const sit = (ps: Per[], table: string, from = 1): Record<string, SeatRef> => {
  const out: Record<string, SeatRef> = {};
  let s = from;
  for (const p of ps) {
    out[p.personId] = { table, seat: s };
    s += p.wheelchair ? 2 : 1;
  }
  return out;
};

describe('checkPlan', () => {
  it('gives 100 to a plan that keeps every rule', () => {
    const a = people('A', 4, [{ elder: true }]);
    const b = people('B', 3);
    const r = checkPlan({
      hall,
      families: [fam('A', { side: 'bride' }), fam('B', { side: 'bride' })],
      people: [...a, ...b],
      relations: [{ familyA: 'A', familyB: 'B', type: 'together' }],
      seats: { ...sit(a, 'T03'), ...sit(b, 'T03', 5) },
    });
    expect(r.violations).toEqual([]);
    expect(r).toMatchObject({ score: 100, valid: true, relationScore: 100 });
    expect(r.relations[0]).toMatchObject({ status: 'held', distance: 0 });
    expect(r.summary).toMatchObject({ peopleComing: 7, seated: 7, unseated: 0, tablesUsed: 1 });
  });

  it('breaks a dislike at the same table (hard) and flags neighbouring tables (soft)', () => {
    const a = people('A', 3);
    const b = people('B', 3);
    const c = people('C', 2);
    const r = checkPlan({
      hall,
      families: [fam('A'), fam('B'), fam('C')],
      people: [...a, ...b, ...c],
      relations: [
        { familyA: 'A', familyB: 'B', type: 'dislike' },
        { familyA: 'A', familyB: 'C', type: 'dislike' },
      ],
      seats: { ...sit(a, 'T03'), ...sit(b, 'T03', 4), ...sit(c, 'T04') },
    });
    expect(r.valid).toBe(false);
    expect(r.violations.map((v) => v.code)).toEqual(['dislike-same-table', 'dislike-neighbours']);
    expect(r.relations.map((x) => x.status)).toEqual(['broken', 'partly']);
    expect(r.relationScore).toBe(25);
    expect(r.score).toBe(100 - 25 - 4);
  });

  it('holds a dislike when the families are far apart', () => {
    const a = people('A', 2);
    const b = people('B', 2);
    const r = checkPlan({ hall, families: [fam('A'), fam('B')], people: [...a, ...b], relations: [{ familyA: 'A', familyB: 'B', type: 'dislike' }], seats: { ...sit(a, 'T03'), ...sit(b, 'T06') } });
    expect(r.relations[0]!.status).toBe('held');
    expect(r.score).toBe(100);
  });

  it('marks together families as partly held at neighbouring tables and broken when far', () => {
    const a = people('A', 2);
    const b = people('B', 2);
    const near = checkPlan({ hall, families: [fam('A'), fam('B')], people: [...a, ...b], relations: [{ familyA: 'A', familyB: 'B', type: 'together' }], seats: { ...sit(a, 'T03'), ...sit(b, 'T04') } });
    expect(near.relations[0]!.status).toBe('partly');
    const far = checkPlan({ hall, families: [fam('A'), fam('B')], people: [...a, ...b], relations: [{ familyA: 'A', familyB: 'B', type: 'together' }], seats: { ...sit(a, 'T03'), ...sit(b, 'T06') } });
    expect(far.relations[0]!.status).toBe('broken');
    expect(far.violations[0]!.code).toBe('together-apart');
  });

  it('catches over-capacity, a shared seat and a wheelchair taking two places', () => {
    const a = people('A', 9, [{ wheelchair: true }]); // 10 units
    const b = people('B', 1);
    const r = checkPlan({ hall, families: [fam('A'), fam('B')], people: [...a, ...b], relations: [], seats: { ...sit(a, 'T02'), 'B-p1': { table: 'T02', seat: 2 } } });
    expect(r.violations.map((v) => v.code).sort()).toEqual(['over-capacity', 'seat-taken']);
  });

  it('catches an elder alone, an elder at a cold table and a split small family', () => {
    const a = people('A', 3, [{ elder: true }]);
    const r = checkPlan({ hall, families: [fam('A')], people: a, relations: [], seats: { 'A-p1': { table: 'T01', seat: 1 }, ...sit(a.slice(1), 'T03') } });
    expect(r.violations.map((v) => v.code)).toEqual(['small-family-split', 'elder-alone', 'elder-cold']);
  });

  it('has no door rule for wheelchairs', () => {
    const a = people('A', 2, [{ wheelchair: true }]);
    expect(checkPlan({ hall, families: [fam('A')], people: a, relations: [], seats: sit(a, 'T03') }).violations).toEqual([]);
  });

  it('flags empty tables in front of people sitting further back', () => {
    const a = people('A', 3);
    const r = checkPlan({ hall, families: [fam('A')], people: a, relations: [], seats: sit(a, 'T12') }); // row C
    const empty = r.violations.find((v) => v.code === 'empty-front')!;
    expect(empty.tables).toHaveLength(11); // rows A and B
    expect(r.score).toBe(100 - 11 * 5);
    const front = checkPlan({ hall, families: [fam('A')], people: a, relations: [], seats: sit(a, 'T06') });
    expect(front.violations).toEqual([]);
  });

  it('flags a table shared by the bride\'s and the groom\'s side', () => {
    const a = people('A', 3);
    const b = people('B', 3);
    const c = people('C', 3);
    const families = [fam('A', { side: 'bride' }), fam('B', { side: 'groom' }), fam('C', { side: 'bride' })];
    const mixed = checkPlan({ hall, families, people: [...a, ...b, ...c], relations: [], seats: { ...sit(a, 'T03'), ...sit(b, 'T03', 4), ...sit(c, 'T04') } });
    expect(mixed.violations.map((v) => v.code)).toEqual(['mixed-side']);
    const oneSide = checkPlan({ hall, families, people: [...a, ...b, ...c], relations: [], seats: { ...sit(a, 'T03'), ...sit(c, 'T03', 4), ...sit(b, 'T04') } });
    expect(oneSide.violations).toEqual([]);
  });

  it('checks large families split over neighbouring tables about 60 / 40', () => {
    const a = people('A', 15);
    const good = checkPlan({ hall, families: [fam('A')], people: a, relations: [], seats: { ...sit(a.slice(0, 9), 'T03'), ...sit(a.slice(9), 'T04') } });
    expect(good.violations).toEqual([]);
    const lopsided = checkPlan({ hall, families: [fam('A')], people: a, relations: [], seats: { ...sit(a.slice(0, 10), 'T03'), ...sit(a.slice(10), 'T04') } });
    expect(lopsided.violations.map((v) => v.code)).toEqual(['split-ratio']); // 10 / 5, and 5 < floor(0.4 * 15) = 6
    const apart = checkPlan({ hall, families: [fam('A')], people: a, relations: [], seats: { ...sit(a.slice(0, 9), 'T03'), ...sit(a.slice(9), 'T06') } });
    expect(apart.violations.map((v) => v.code)).toEqual(['large-family-far']);
  });

  it('reports unseated people, people seated who are not coming, and close families far from the stage', () => {
    const a = people('A', 2);
    const b = people('B', 2);
    const c = people('C', 1);
    const r = checkPlan({
      hall,
      families: [fam('A', { close: true, side: 'groom' }), fam('B', { rsvp: 'no' }), fam('C')],
      people: [...a, ...b, ...c],
      relations: [],
      seats: { ...sit(a, 'T35'), ...sit(b, 'T36') },
    });
    expect(r.violations.map((v) => v.code)).toEqual(['not-coming-seated', 'not-coming-seated', 'empty-front', 'close-far', 'unseated']);
    expect(r.summary).toMatchObject({ familiesComing: 2, peopleComing: 3, seated: 2, unseated: 1 });
  });

  it('refuses seats at unknown tables or seat numbers', () => {
    const a = people('A', 2, [{ wheelchair: true }]);
    const r = checkPlan({ hall, families: [fam('A')], people: a, relations: [], seats: { 'A-p1': { table: 'T14', seat: 10 }, 'A-p2': { table: 'T99', seat: 1 }, ghost: { table: 'T14', seat: 1 } } });
    expect(r.violations.map((v) => v.code).sort()).toEqual(['bad-seat', 'unknown-person', 'unknown-table', 'unseated'].sort());
  });
});

describe('check handler', () => {
  const ddbMock = mockClient(DynamoDBDocumentClient);
  beforeEach(() => {
    ddbMock.reset();
    process.env.TABLE_NAME = 'test-table';
  });

  it('loads the marriage and hall, then checks the seats', async () => {
    const pk = 'MARRIAGE#m1';
    ddbMock.on(QueryCommand, { ExpressionAttributeValues: { ':pk': pk } }).resolves({
      Items: [
        { PK: pk, SK: 'META', entity: 'Marriage', marriageId: 'm1' },
        { PK: pk, SK: 'FAMILY#A', entity: 'Family', familyId: 'A', name: 'Rao', rsvp: 'yes' },
        { PK: pk, SK: 'FAMILY#B', entity: 'Family', familyId: 'B', name: 'Iyer', rsvp: 'yes' },
        { PK: pk, SK: 'PERSON#A#a1', entity: 'Person', familyId: 'A', personId: 'a1', name: 'Asha', elder: false, wheelchair: false },
        { PK: pk, SK: 'PERSON#B#b1', entity: 'Person', familyId: 'B', personId: 'b1', name: 'Bala', elder: false, wheelchair: false },
        { PK: pk, SK: 'REL#A#B', entity: 'Relation', familyA: 'A', familyB: 'B', type: 'dislike' },
      ],
    });
    ddbMock.on(QueryCommand, { ExpressionAttributeValues: { ':pk': 'HALL#main' } }).resolves({ Items: toHallItems(hall) });

    const res = await handler({ marriageId: 'm1', seats: { a1: { table: 'T03', seat: 1 }, b1: { table: 'T03', seat: 2 } } });
    expect(res).toMatchObject({ marriageId: 'm1', valid: false, score: 75, relationScore: 0 });
    expect(res.relations[0]).toMatchObject({ type: 'dislike', status: 'broken', familyA: { name: 'Rao' }, familyB: { name: 'Iyer' } });
  });

  it('rejects bad input', async () => {
    await expect(handler({ seats: {} })).rejects.toThrow('marriageId is required');
    await expect(handler({ marriageId: 'm1', seats: { a1: { table: 'T14' } } })).rejects.toThrow('seats.a1');
  });
});
