import { beforeEach, describe, expect, it } from 'vitest';
import { mockClient } from 'aws-sdk-client-mock';
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import { handler } from '../src/handlers/join/join';
import { makeEvent, parse } from './helpers';

const ddbMock = mockClient(DynamoDBDocumentClient);

const family = { PK: 'MARRIAGE#m1', SK: 'FAMILY#f1', entity: 'Family', marriageId: 'm1', familyId: 'f1', name: 'Sharma', GSI1PK: 'JOIN#abc' };
const memberKey = { Key: { PK: 'MARRIAGE#m1', SK: 'MEMBER#user-123' } };
const join = (body: unknown = { name: 'Ravi' }) => handler(makeEvent({ body, params: { code: 'abc' } }));

beforeEach(() => {
  ddbMock.reset();
  process.env.TABLE_NAME = 'test-table';
  ddbMock.on(QueryCommand).resolves({ Items: [family] });
  ddbMock.on(GetCommand).resolves({});
  ddbMock.on(GetCommand, memberKey).resolves({});
  ddbMock.on(TransactWriteCommand).resolves({});
  ddbMock.on(PutCommand).resolves({});
});

describe('POST /join/{code}', () => {
  it('first person to join becomes head', async () => {
    ddbMock.on(UpdateCommand).resolves({ Attributes: { ...family, headUserId: 'user-123' } });
    const res = await join();

    expect(res.statusCode).toBe(201);
    expect(parse(res)).toEqual({ marriageId: 'm1', family: { familyId: 'f1', name: 'Sharma' }, role: 'head', seatAdded: true });

    expect(ddbMock.commandCalls(QueryCommand)[0]!.args[0].input).toMatchObject({
      IndexName: 'GSI1',
      ExpressionAttributeValues: { ':pk': 'JOIN#abc' },
    });
    const [member, person] = ddbMock.commandCalls(TransactWriteCommand)[0]!.args[0].input.TransactItems!;
    expect(member!.Put!.Item).toMatchObject({ SK: 'MEMBER#user-123', role: 'guest', familyId: 'f1', GSI1PK: 'USER#user-123' });
    expect(member!.Put!.ConditionExpression).toBe('attribute_not_exists(PK)');
    expect(person!.Put!.Item).toMatchObject({ entity: 'Person', familyId: 'f1', name: 'Ravi', userId: 'user-123', elder: false });

    const profile = ddbMock.commandCalls(PutCommand)[0]!.args[0].input;
    expect(profile.Item).toMatchObject({ PK: 'USER#user-123', SK: 'PROFILE', userType: 'attendant' });
    expect(profile.ConditionExpression).toBe('attribute_not_exists(PK)');

    const update = ddbMock.commandCalls(UpdateCommand)[0]!.args[0].input;
    expect(update.UpdateExpression).toBe('SET headUserId = if_not_exists(headUserId, :me)');
  });

  it('later people join as members', async () => {
    ddbMock.on(UpdateCommand).resolves({ Attributes: { ...family, headUserId: 'first-person' } });
    const res = await join();
    expect(res.statusCode).toBe(201);
    expect(parse(res).role).toBe('member');
  });

  it('keeps an existing profile (e.g. an organiser\'s)', async () => {
    ddbMock.on(PutCommand).rejects(Object.assign(new Error('exists'), { name: 'ConditionalCheckFailedException' }));
    ddbMock.on(UpdateCommand).resolves({ Attributes: { ...family, headUserId: 'first-person' } });
    expect((await join()).statusCode).toBe(201);
  });

  it('joining the same family again changes nothing and returns 200', async () => {
    ddbMock.on(GetCommand, memberKey).resolves({ Item: { role: 'guest', familyId: 'f1', userId: 'user-123' } });
    ddbMock.on(UpdateCommand).resolves({ Attributes: { ...family, headUserId: 'user-123' } });
    const res = await join();
    expect(res.statusCode).toBe(200);
    expect(parse(res).role).toBe('head');
    expect(ddbMock.commandCalls(TransactWriteCommand)).toHaveLength(0);
  });

  it('refuses a second family in the same marriage', async () => {
    ddbMock.on(GetCommand, memberKey).resolves({ Item: { role: 'guest', familyId: 'other', userId: 'user-123' } });
    const res = await join();
    expect(res.statusCode).toBe(409);
    expect(ddbMock.commandCalls(TransactWriteCommand)).toHaveLength(0);
    expect(ddbMock.commandCalls(UpdateCommand)).toHaveLength(0);
  });

  it('refuses the organiser', async () => {
    ddbMock.on(GetCommand, memberKey).resolves({ Item: { role: 'organiser', userId: 'user-123' } });
    expect((await join()).statusCode).toBe(409);
  });

  it('returns 404 for an unknown code', async () => {
    ddbMock.on(QueryCommand).resolves({ Items: [] });
    const res = await join();
    expect(res.statusCode).toBe(404);
    expect(parse(res).error.message).toBe('This join link is not valid');
  });

  it('needs a name', async () => {
    const res = await join({});
    expect(res.statusCode).toBe(400);
    expect(parse(res).error.details).toEqual({ name: 'Required' });
    expect(ddbMock.commandCalls(QueryCommand)).toHaveLength(0);
  });

  it('while the seating is locked, joins without adding a seat', async () => {
    ddbMock.on(GetCommand, { Key: { PK: 'MARRIAGE#m1', SK: 'META' } }).resolves({ Item: { seatingLocked: true } });
    ddbMock.on(UpdateCommand).resolves({ Attributes: { ...family, headUserId: 'first-person' } });
    const res = await join();
    expect(res.statusCode).toBe(201);
    expect(parse(res)).toMatchObject({ role: 'member', seatAdded: false });
    const items = ddbMock.commandCalls(TransactWriteCommand)[0]!.args[0].input.TransactItems!;
    expect(items.map((i) => i.Put!.Item!.entity)).toEqual(['Member']);
  });
});
