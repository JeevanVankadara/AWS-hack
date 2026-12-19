import { beforeEach, describe, expect, it } from 'vitest';
import { mockClient } from 'aws-sdk-client-mock';
import {
  BatchGetCommand,
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  QueryCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import { handler as listRelations } from '../src/handlers/relations/list';
import { handler as putRelation } from '../src/handlers/relations/put';
import { handler as deleteRelation } from '../src/handlers/relations/delete';
import { makeEvent, parse } from './helpers';

const ddbMock = mockClient(DynamoDBDocumentClient);

const PK = 'MARRIAGE#m1';
const memberKey = { Key: { PK, SK: 'MEMBER#user-123' } };
const family = (id: string, name: string) => ({ PK, SK: `FAMILY#${id}`, entity: 'Family', familyId: id, name });
const asOrganiser = () => ddbMock.on(GetCommand, memberKey).resolves({ Item: { role: 'organiser', userId: 'user-123' } });
const asHead = () => ddbMock.on(GetCommand, memberKey).resolves({ Item: { role: 'guest', familyId: 'f1', userId: 'user-123' } });
const pair = (a: string, b: string) => ({ marriageId: 'm1', familyId: a, otherFamilyId: b });
const bothFamilies = () =>
  ddbMock.on(BatchGetCommand).resolves({ Responses: { 'test-table': [family('f1', 'Sharma'), family('f2', 'Reddy')] } });

beforeEach(() => {
  ddbMock.reset();
  process.env.TABLE_NAME = 'test-table';
  ddbMock.on(GetCommand).resolves({});
});

describe('PUT /marriages/{marriageId}/relations/{familyId}/{otherFamilyId}', () => {
  const put = (a: string, b: string, body: unknown) => putRelation(makeEvent({ body, params: pair(a, b) }));
  const stored = (extra: Record<string, unknown> = {}) => ({
    PK, SK: 'REL#f1#f2', entity: 'Relation', marriageId: 'm1', familyA: 'f1', familyB: 'f2',
    type: 'dislike', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z', ...extra,
  });

  it('stores one item per pair, with the ids sorted whichever order they come in', async () => {
    asOrganiser();
    bothFamilies();
    ddbMock.on(UpdateCommand).callsFake((input) => ({
      Attributes: { ...stored(), createdAt: input.ExpressionAttributeValues[':updatedAt'], note: 'land dispute' },
    }));

    const res = await put('f2', 'f1', { type: 'dislike', note: '  land dispute ' });

    expect(res.statusCode).toBe(201);
    const input = ddbMock.commandCalls(UpdateCommand)[0]!.args[0].input;
    expect(input.Key).toEqual({ PK, SK: 'REL#f1#f2' });
    expect(input.ExpressionAttributeValues).toMatchObject({ ':familyA': 'f1', ':familyB': 'f2', ':type': 'dislike', ':note': 'land dispute' });
    expect(input.UpdateExpression).toContain('#createdAt = if_not_exists(#createdAt, :updatedAt)');
    expect(parse(res).relation).toMatchObject({
      type: 'dislike',
      familyA: { familyId: 'f1', name: 'Sharma' },
      familyB: { familyId: 'f2', name: 'Reddy' },
      note: 'land dispute',
    });
  });

  it('replaces the type of an existing pair and removes a note that was left out', async () => {
    asOrganiser();
    bothFamilies();
    ddbMock.on(UpdateCommand).resolves({ Attributes: stored({ type: 'together', updatedAt: '2026-12-18T00:00:00.000Z' }) });

    const res = await put('f1', 'f2', { type: 'together' });

    expect(res.statusCode).toBe(200);
    const input = ddbMock.commandCalls(UpdateCommand)[0]!.args[0].input;
    expect(input.UpdateExpression).toMatch(/ REMOVE #note$/);
    expect(input.ExpressionAttributeValues).not.toHaveProperty(':note');
    expect(parse(res).relation.note).toBeNull();
  });

  it('refuses a family paired with itself', async () => {
    asOrganiser();
    const res = await put('f1', 'f1', { type: 'dislike' });
    expect(res.statusCode).toBe(400);
    expect(ddbMock.commandCalls(UpdateCommand)).toHaveLength(0);
  });

  it('checks the type and the note length', async () => {
    asOrganiser();
    const res = await put('f1', 'f2', { type: 'enemy', note: 'x'.repeat(201) });
    expect(res.statusCode).toBe(400);
    expect(parse(res).error.details).toEqual({
      type: 'Must be "dislike" or "together"',
      note: 'Must be at most 200 characters',
    });
  });

  it('both families must be in the marriage', async () => {
    asOrganiser();
    ddbMock.on(BatchGetCommand).resolves({ Responses: { 'test-table': [family('f1', 'Sharma')] } });
    const res = await put('f1', 'ghost', { type: 'dislike' });
    expect(res.statusCode).toBe(404);
    expect(ddbMock.commandCalls(UpdateCommand)).toHaveLength(0);
  });

  it('a family head cannot add relations', async () => {
    asHead();
    const res = await put('f1', 'f2', { type: 'dislike' });
    expect(res.statusCode).toBe(403);
    expect(ddbMock.commandCalls(UpdateCommand)).toHaveLength(0);
  });
});

describe('GET /marriages/{marriageId}/relations', () => {
  const list = (query?: Record<string, string>) => {
    const event = makeEvent({ params: { marriageId: 'm1' } });
    event.queryStringParameters = query;
    return listRelations(event);
  };
  const rel = (a: string, b: string, type: string) => ({ PK, SK: `REL#${a}#${b}`, entity: 'Relation', familyA: a, familyB: b, type, createdAt: '', updatedAt: '' });

  beforeEach(() => {
    ddbMock.on(QueryCommand, { ExpressionAttributeValues: { ':pk': PK, ':sk': 'REL#' } }).resolves({
      Items: [rel('f2', 'f3', 'together'), rel('f1', 'f2', 'dislike')],
    });
    ddbMock.on(QueryCommand, { ExpressionAttributeValues: { ':pk': PK, ':sk': 'FAMILY#' } }).resolves({
      Items: [{ familyId: 'f1', name: 'Sharma' }, { familyId: 'f2', name: 'Reddy' }, { familyId: 'f3', name: 'Iyer' }],
    });
  });

  it('organiser sees every relation with family names, reading only relation and family items', async () => {
    asOrganiser();
    const res = await list();
    expect(res.statusCode).toBe(200);
    const { relations } = parse(res);
    expect(relations.map((r: { type: string }) => r.type)).toEqual(['dislike', 'together']);
    expect(relations[0]).toMatchObject({ familyA: { name: 'Sharma' }, familyB: { name: 'Reddy' }, note: null });
    const prefixes = ddbMock.commandCalls(QueryCommand).map((c) => c.args[0].input.ExpressionAttributeValues![':sk']);
    expect(prefixes.sort()).toEqual(['FAMILY#', 'REL#']);
  });

  it('filters by type and by family', async () => {
    asOrganiser();
    expect(parse(await list({ type: 'together' })).relations).toHaveLength(1);
    expect(parse(await list({ familyId: 'f1' })).relations).toHaveLength(1);
    expect(parse(await list({ familyId: 'f2' })).relations).toHaveLength(2);
    expect((await list({ type: 'enemy' })).statusCode).toBe(400);
  });

  it('a family head cannot see relations', async () => {
    asHead();
    expect((await list()).statusCode).toBe(403);
    expect(ddbMock.commandCalls(QueryCommand)).toHaveLength(0);
  });
});

describe('DELETE /marriages/{marriageId}/relations/{familyId}/{otherFamilyId}', () => {
  it('deletes the pair whichever order the ids come in', async () => {
    asOrganiser();
    ddbMock.on(DeleteCommand).resolves({});
    const res = await deleteRelation(makeEvent({ params: pair('f2', 'f1') }));
    expect(res.statusCode).toBe(204);
    expect(ddbMock.commandCalls(DeleteCommand)[0]!.args[0].input.Key).toEqual({ PK, SK: 'REL#f1#f2' });
  });

  it('a family head cannot delete relations', async () => {
    asHead();
    expect((await deleteRelation(makeEvent({ params: pair('f1', 'f2') }))).statusCode).toBe(403);
  });
});
