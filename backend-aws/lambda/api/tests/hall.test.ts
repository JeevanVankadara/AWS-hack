import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { mockClient } from 'aws-sdk-client-mock';
import { DynamoDBDocumentClient, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { handler } from '../src/handlers/hall/get';
import { fromHallItems, toHallItems, validateHallLayout, type HallLayout } from '../src/lib/hall';
import { makeEvent, parse } from './helpers';

const ddbMock = mockClient(DynamoDBDocumentClient);
const layout = JSON.parse(readFileSync(resolve(__dirname, '../../../hall/hall-layout.json'), 'utf8')) as HallLayout;

beforeEach(() => {
  ddbMock.reset();
  process.env.TABLE_NAME = 'test-table';
});

describe('hall-layout.json', () => {
  it('has no problems', () => {
    expect(validateHallLayout(layout)).toEqual([]);
  });

  it('has 40 tables of 10 seats: 30 round and 10 rectangle', () => {
    expect(layout.tables).toHaveLength(40);
    expect(layout.tables.filter((t) => t.shape === 'round')).toHaveLength(30);
    expect(layout.tables.filter((t) => t.shape === 'rectangle')).toHaveLength(10);
    expect(layout.tables.every((t) => t.capacity === 10 && t.seats.length === 10)).toBe(true);
  });

  it('is coldest next to the window walls and warmest in the middle', () => {
    const rowA = layout.tables.filter((t) => t.row === 'A').map((t) => t.warmth);
    expect(rowA).toEqual([0, 2, 4, 4, 2, 0]);
    const rowB = layout.tables.filter((t) => t.row === 'B').map((t) => t.warmth);
    expect(rowB).toEqual([1, 3, 4, 3, 1]);
  });
});

describe('validateHallLayout', () => {
  it('catches a duplicate table and a seat count that does not match capacity', () => {
    const first = layout.tables[0]!;
    const broken: HallLayout = { ...layout, tables: [first, { ...first, number: 99, capacity: 12 }] };
    const problems = validateHallLayout(broken);
    expect(problems.some((p) => p.includes('tableId is used twice'))).toBe(true);
    expect(problems.some((p) => p.includes('has 10 seats but capacity 12'))).toBe(true);
  });
});

describe('hall items', () => {
  it('stores one META item and one item per table, and reads back the same layout', () => {
    const items = toHallItems(layout);
    expect(items).toHaveLength(41);
    expect(items[0]).toMatchObject({ PK: 'HALL#main', SK: 'META', entity: 'HallMeta' });
    expect(items[1]).toMatchObject({ PK: 'HALL#main', SK: 'TABLE#T01', entity: 'HallTable' });
    expect(fromHallItems([...items].reverse())).toEqual(layout);
  });
});

describe('GET /hall handler', () => {
  it('returns the stored hall', async () => {
    ddbMock.on(QueryCommand).resolves({ Items: toHallItems(layout) });
    const res = await handler(makeEvent());
    expect(res.statusCode).toBe(200);
    const body = parse(res);
    expect(body.hall.tables).toHaveLength(40);
    expect(body.hall.tables[13].seats[5].seatId).toBe('T14-S06');
    expect(ddbMock.commandCalls(QueryCommand)[0]!.args[0].input.ExpressionAttributeValues).toEqual({ ':pk': 'HALL#main' });
  });

  it('returns 404 when the hall has not been stored', async () => {
    ddbMock.on(QueryCommand).resolves({ Items: [] });
    const res = await handler(makeEvent());
    expect(res.statusCode).toBe(404);
  });
});
