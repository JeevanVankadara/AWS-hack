import { beforeEach, describe, expect, it } from 'vitest';
import { mockClient } from 'aws-sdk-client-mock';
import { BatchGetCommand, DynamoDBDocumentClient, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { handler } from '../src/handlers/marriages/list';
import { makeEvent, parse } from './helpers';

const ddbMock = mockClient(DynamoDBDocumentClient);

const marriage = (id: string, date: string, createdAt = '2026-12-01T00:00:00.000Z') => ({
  PK: `MARRIAGE#${id}`,
  SK: 'META',
  entity: 'Marriage',
  marriageId: id,
  title: `Wedding ${id}`,
  brideName: 'B',
  groomName: 'G',
  date,
  createdAt,
  updatedAt: createdAt,
});
const member = (id: string, role: 'organiser' | 'guest', familyId?: string) => ({
  PK: `MARRIAGE#${id}`,
  SK: 'MEMBER#user-123',
  entity: 'Member',
  marriageId: id,
  userId: 'user-123',
  role,
  familyId,
});

beforeEach(() => {
  ddbMock.reset();
  process.env.TABLE_NAME = 'test-table';
});

describe('GET /marriages handler', () => {
  it('looks up only the signed-in user\'s memberships in GSI1', async () => {
    ddbMock.on(QueryCommand).resolves({ Items: [] });
    const res = await handler(makeEvent());

    expect(res.statusCode).toBe(200);
    expect(parse(res)).toEqual({ marriages: [] });
    const input = ddbMock.commandCalls(QueryCommand)[0]!.args[0].input;
    expect(input.IndexName).toBe('GSI1');
    expect(input.ExpressionAttributeValues).toEqual({ ':pk': 'USER#user-123', ':sk': 'MARRIAGE#' });
    expect(ddbMock.commandCalls(BatchGetCommand)).toHaveLength(0);
  });

  it('returns each marriage with the user\'s role, sorted by date, without internal fields', async () => {
    ddbMock
      .on(QueryCommand)
      .resolvesOnce({ Items: [member('c', 'organiser')], LastEvaluatedKey: { PK: 'x', SK: 'y' } })
      .resolvesOnce({ Items: [member('a', 'guest', 'fa'), member('b', 'guest', 'fb')] });
    ddbMock.on(BatchGetCommand).resolves({
      Responses: {
        'test-table': [
          marriage('c', '2027-03-01'),
          marriage('a', '2027-01-10'),
          marriage('b', '2027-01-10', '2026-11-01T00:00:00.000Z'),
          { PK: 'MARRIAGE#a', SK: 'FAMILY#fa', entity: 'Family', headUserId: 'user-123' },
          { PK: 'MARRIAGE#b', SK: 'FAMILY#fb', entity: 'Family', headUserId: 'someone-else' },
        ],
      },
    });

    const { marriages } = parse(await handler(makeEvent()));

    expect(ddbMock.commandCalls(QueryCommand)).toHaveLength(2);
    expect(marriages.map((m: { marriageId: string; role: string }) => [m.marriageId, m.role])).toEqual([
      ['b', 'member'],
      ['a', 'head'],
      ['c', 'organiser'],
    ]);
    expect(marriages[0].status).toBe('Going to happen');
    expect(marriages[0]).not.toHaveProperty('PK');
    expect(marriages[0]).not.toHaveProperty('venue');
  });

  it('skips a membership whose marriage is missing', async () => {
    ddbMock.on(QueryCommand).resolves({ Items: [member('gone', 'organiser')] });
    ddbMock.on(BatchGetCommand).resolves({ Responses: { 'test-table': [] } });
    expect(parse(await handler(makeEvent()))).toEqual({ marriages: [] });
  });

  it('returns 401 without a user id', async () => {
    const res = await handler(makeEvent({ sub: null }));
    expect(res.statusCode).toBe(401);
    expect(ddbMock.commandCalls(QueryCommand)).toHaveLength(0);
  });
});
