import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mockClient } from 'aws-sdk-client-mock';
import { DynamoDBDocumentClient, GetCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb';
import { handler, validateCreateMarriage } from '../src/handlers/marriages/create';
import { makeEvent, parse } from './helpers';

const ddbMock = mockClient(DynamoDBDocumentClient);

const valid = { brideName: 'Priya', groomName: 'Arjun', date: '2027-01-15' };
const profileKey = { Key: { PK: 'USER#user-123', SK: 'PROFILE' } };

beforeEach(() => {
  ddbMock.reset();
  process.env.TABLE_NAME = 'test-table';
  ddbMock.on(GetCommand, profileKey).resolves({ Item: { userType: 'organiser' } });
});

describe('validateCreateMarriage', () => {
  it('trims fields and builds a default title', () => {
    const out = validateCreateMarriage({ brideName: '  Priya ', groomName: 'Arjun', date: '2027-01-15' });
    expect(out).toEqual({ brideName: 'Priya', groomName: 'Arjun', date: '2027-01-15', title: 'Priya & Arjun' });
  });

  it('keeps a custom title', () => {
    expect(validateCreateMarriage({ ...valid, title: 'Big Fat Wedding' }).title).toBe('Big Fat Wedding');
  });

  it('reports every missing required field', () => {
    try {
      validateCreateMarriage({});
      expect.unreachable();
    } catch (e: any) {
      expect(e.statusCode).toBe(400);
      expect(e.details).toEqual({ brideName: 'Required', groomName: 'Required', date: 'Required' });
    }
  });

  it.each(['2027-02-30', '2027-13-01', '15-01-2027', '2027-1-5', 'tomorrow'])('rejects bad date %s', (date) => {
    expect(() => validateCreateMarriage({ ...valid, date })).toThrow('Invalid marriage details');
  });

  it('ignores a venue sent by an old client', () => {
    expect(validateCreateMarriage({ ...valid, venue: 'Taj Hall' })).not.toHaveProperty('venue');
  });

  it('accepts a leap day', () => {
    expect(validateCreateMarriage({ ...valid, date: '2028-02-29' }).date).toBe('2028-02-29');
  });

  it('rejects non-text and too-long values', () => {
    try {
      validateCreateMarriage({ ...valid, brideName: 42, title: 'x'.repeat(121) });
      expect.unreachable();
    } catch (e: any) {
      expect(e.details).toEqual({ brideName: 'Must be text', title: 'Must be at most 120 characters' });
    }
  });
});

describe('POST /marriages handler', () => {
  it('saves the marriage and the organiser membership together and returns 201', async () => {
    ddbMock.on(TransactWriteCommand).resolves({});
    const res = await handler(makeEvent({ body: valid }));

    expect(res.statusCode).toBe(201);
    const { marriage } = parse(res);
    expect(marriage).toMatchObject({ ...valid, title: 'Priya & Arjun', role: 'organiser' });
    expect(['Completed', 'Ongoing', 'Going to happen']).toContain(marriage.status);
    expect(marriage.marriageId).toMatch(/^[0-9a-f-]{36}$/);
    expect(marriage).not.toHaveProperty('PK');
    expect(marriage).not.toHaveProperty('venue');

    const [put1, put2] = ddbMock.commandCalls(TransactWriteCommand)[0]!.args[0].input.TransactItems!;
    expect(put1!.Put!.ConditionExpression).toBe('attribute_not_exists(PK)');
    expect(put1!.Put!.Item).toMatchObject({ PK: `MARRIAGE#${marriage.marriageId}`, SK: 'META', entity: 'Marriage' });
    // Status is worked out on read, never saved; there is no venue.
    expect(put1!.Put!.Item).not.toHaveProperty('status');
    expect(put1!.Put!.Item).not.toHaveProperty('venue');
    expect(put2!.Put!.Item).toMatchObject({
      PK: `MARRIAGE#${marriage.marriageId}`,
      SK: 'MEMBER#user-123',
      role: 'organiser',
      GSI1PK: 'USER#user-123',
      GSI1SK: `MARRIAGE#${marriage.marriageId}`,
    });
  });

  it('accepts a base64-encoded body', async () => {
    ddbMock.on(TransactWriteCommand).resolves({});
    const res = await handler(makeEvent({ body: valid, base64: true }));
    expect(res.statusCode).toBe(201);
  });

  it.each([
    ['an attendant', { Item: { userType: 'attendant' } }],
    ['a user with no profile', {}],
  ])('returns 403 for %s and does not write', async (_name, profile) => {
    ddbMock.on(GetCommand, profileKey).resolves(profile);
    const res = await handler(makeEvent({ body: valid }));
    expect(res.statusCode).toBe(403);
    expect(ddbMock.commandCalls(TransactWriteCommand)).toHaveLength(0);
  });

  it('returns 401 without a user id and does not write', async () => {
    const res = await handler(makeEvent({ sub: null, body: valid }));
    expect(res.statusCode).toBe(401);
    expect(ddbMock.commandCalls(TransactWriteCommand)).toHaveLength(0);
  });

  it.each([
    ['missing body', undefined],
    ['invalid JSON', '{nope'],
    ['JSON array', '[]'],
  ])('returns 400 for %s', async (_name, rawBody) => {
    const res = await handler(makeEvent({ rawBody }));
    expect(res.statusCode).toBe(400);
    expect(parse(res).error.code).toBe('BAD_REQUEST');
  });

  it('returns 400 with field details for invalid input', async () => {
    const res = await handler(makeEvent({ body: { ...valid, date: '2027-02-30' } }));
    expect(res.statusCode).toBe(400);
    expect(parse(res).error.details).toEqual({ date: 'Must be a valid date in YYYY-MM-DD format' });
  });

  it('returns 500 without leaking details when DynamoDB fails', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    ddbMock.on(TransactWriteCommand).rejects(new Error('boom'));
    const res = await handler(makeEvent({ body: valid }));
    expect(res.statusCode).toBe(500);
    expect(parse(res).error).toEqual({ code: 'INTERNAL', message: 'Something went wrong' });
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});
