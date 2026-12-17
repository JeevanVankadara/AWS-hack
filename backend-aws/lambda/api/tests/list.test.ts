import { beforeEach, describe, expect, it } from 'vitest';
import { mockClient } from 'aws-sdk-client-mock';
import { DynamoDBDocumentClient, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { handler } from '../src/handlers/marriages/list';
import { makeEvent, parse } from './helpers';

const ddbMock = mockClient(DynamoDBDocumentClient);

const item = (id: string, date: string, createdAt = '2026-12-01T00:00:00.000Z') => ({
  PK: 'USER#user-123',
  SK: `MARRIAGE#${id}`,
  entity: 'Marriage',
  ownerId: 'user-123',
  marriageId: id,
  title: `Wedding ${id}`,
  brideName: 'B',
  groomName: 'G',
  date,
  venue: null,
  createdAt,
  updatedAt: createdAt,
});

beforeEach(() => {
  ddbMock.reset();
  process.env.TABLE_NAME = 'test-table';
});

describe('GET /marriages handler', () => {
  it('queries only the signed-in user\'s marriages', async () => {
    ddbMock.on(QueryCommand).resolves({ Items: [] });
    const res = await handler(makeEvent());

    expect(res.statusCode).toBe(200);
    expect(parse(res)).toEqual({ marriages: [] });
    const input = ddbMock.commandCalls(QueryCommand)[0]!.args[0].input;
    expect(input.TableName).toBe('test-table');
    expect(input.ExpressionAttributeValues).toEqual({ ':pk': 'USER#user-123', ':sk': 'MARRIAGE#' });
  });

  it('follows pagination, sorts by date, and hides internal fields', async () => {
    ddbMock
      .on(QueryCommand)
      .resolvesOnce({ Items: [item('c', '2027-03-01')], LastEvaluatedKey: { PK: 'x', SK: 'y' } })
      .resolvesOnce({ Items: [item('a', '2027-01-10'), item('b', '2027-01-10', '2026-11-01T00:00:00.000Z')] });

    const res = await handler(makeEvent());
    const { marriages } = parse(res);

    expect(ddbMock.commandCalls(QueryCommand)).toHaveLength(2);
    expect(ddbMock.commandCalls(QueryCommand)[1]!.args[0].input.ExclusiveStartKey).toEqual({ PK: 'x', SK: 'y' });
    expect(marriages.map((m: { marriageId: string }) => m.marriageId)).toEqual(['b', 'a', 'c']);
    expect(marriages[0]).not.toHaveProperty('PK');
    expect(marriages[0]).not.toHaveProperty('ownerId');
  });

  it('returns 401 without a user id', async () => {
    const res = await handler(makeEvent({ sub: null }));
    expect(res.statusCode).toBe(401);
    expect(ddbMock.commandCalls(QueryCommand)).toHaveLength(0);
  });
});
