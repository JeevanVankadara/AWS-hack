import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mockClient } from 'aws-sdk-client-mock';
import { DynamoDBDocumentClient, PutCommand } from '@aws-sdk/lib-dynamodb';
import { handler, validateCreateMarriage } from '../src/handlers/marriages/create';
import { makeEvent, parse } from './helpers';

const ddbMock = mockClient(DynamoDBDocumentClient);

const valid = { brideName: 'Priya', groomName: 'Arjun', date: '2027-01-15', venue: 'Taj Hall' };

beforeEach(() => {
  ddbMock.reset();
  process.env.TABLE_NAME = 'test-table';
});

describe('validateCreateMarriage', () => {
  it('trims fields and builds a default title', () => {
    const out = validateCreateMarriage({ brideName: '  Priya ', groomName: 'Arjun', date: '2027-01-15' });
    expect(out).toEqual({ brideName: 'Priya', groomName: 'Arjun', date: '2027-01-15', venue: null, title: 'Priya & Arjun' });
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

  it('accepts a leap day', () => {
    expect(validateCreateMarriage({ ...valid, date: '2028-02-29' }).date).toBe('2028-02-29');
  });

  it('rejects non-text and too-long values', () => {
    try {
      validateCreateMarriage({ ...valid, brideName: 42, venue: 'x'.repeat(121) });
      expect.unreachable();
    } catch (e: any) {
      expect(e.details).toEqual({ brideName: 'Must be text', venue: 'Must be at most 120 characters' });
    }
  });
});

describe('POST /marriages handler', () => {
  it('creates the marriage under the signed-in user and returns 201', async () => {
    ddbMock.on(PutCommand).resolves({});
    const res = await handler(makeEvent({ body: valid }));

    expect(res.statusCode).toBe(201);
    const { marriage } = parse(res);
    expect(marriage).toMatchObject({ ...valid, title: 'Priya & Arjun' });
    expect(marriage.marriageId).toMatch(/^[0-9a-f-]{36}$/);
    expect(marriage.createdAt).toBe(marriage.updatedAt);
    // Internal fields never leak to the client.
    expect(marriage).not.toHaveProperty('PK');
    expect(marriage).not.toHaveProperty('ownerId');

    const calls = ddbMock.commandCalls(PutCommand);
    expect(calls).toHaveLength(1);
    const input = calls[0]!.args[0].input;
    expect(input.TableName).toBe('test-table');
    expect(input.ConditionExpression).toBe('attribute_not_exists(PK)');
    expect(input.Item).toMatchObject({
      PK: 'USER#user-123',
      SK: `MARRIAGE#${marriage.marriageId}`,
      entity: 'Marriage',
      ownerId: 'user-123',
    });
  });

  it('accepts a base64-encoded body', async () => {
    ddbMock.on(PutCommand).resolves({});
    const res = await handler(makeEvent({ body: valid, base64: true }));
    expect(res.statusCode).toBe(201);
  });

  it('returns 401 without a user id and does not write', async () => {
    const res = await handler(makeEvent({ sub: null, body: valid }));
    expect(res.statusCode).toBe(401);
    expect(ddbMock.commandCalls(PutCommand)).toHaveLength(0);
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
    ddbMock.on(PutCommand).rejects(new Error('boom'));
    const res = await handler(makeEvent({ body: valid }));
    expect(res.statusCode).toBe(500);
    expect(parse(res).error).toEqual({ code: 'INTERNAL', message: 'Something went wrong' });
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});
