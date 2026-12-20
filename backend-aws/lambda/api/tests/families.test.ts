import { beforeEach, describe, expect, it } from 'vitest';
import { mockClient } from 'aws-sdk-client-mock';
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import { handler as createFamily } from '../src/handlers/families/create';
import { handler as listFamilies } from '../src/handlers/families/list';
import { handler as updateFamily } from '../src/handlers/families/update';
import { handler as getMarriage } from '../src/handlers/marriages/get';
import { handler as lockSeating } from '../src/handlers/marriages/lock';
import { handler as createPerson } from '../src/handlers/people/create';
import { handler as updatePerson } from '../src/handlers/people/update';
import { handler as deletePerson } from '../src/handlers/people/delete';
import { makeEvent, parse } from './helpers';

const ddbMock = mockClient(DynamoDBDocumentClient);

const PK = 'MARRIAGE#m1';
const memberKey = { Key: { PK, SK: 'MEMBER#user-123' } };
const familyKey = (id: string) => ({ Key: { PK, SK: `FAMILY#${id}` } });
const family = (id: string, headUserId?: string) => ({
  PK, SK: `FAMILY#${id}`, entity: 'Family', marriageId: 'm1', familyId: id, name: `Family ${id}`,
  headUserId, GSI1PK: `JOIN#code-${id}`, GSI1SK: 'FAMILY', createdAt: `2026-12-18T00:00:0${id === 'f1' ? 1 : 2}.000Z`, updatedAt: '',
});
const asOrganiser = () => ddbMock.on(GetCommand, memberKey).resolves({ Item: { role: 'organiser', userId: 'user-123' } });
const asGuestOf = (familyId: string) =>
  ddbMock.on(GetCommand, memberKey).resolves({ Item: { role: 'guest', familyId, userId: 'user-123' } });
const p = (extra: Record<string, string> = {}) => ({ marriageId: 'm1', familyId: 'f1', ...extra });

beforeEach(() => {
  ddbMock.reset();
  process.env.TABLE_NAME = 'test-table';
  ddbMock.on(GetCommand).resolves({});
});

describe('GET /marriages/{marriageId}', () => {
  const marriage = { PK, SK: 'META', entity: 'Marriage', marriageId: 'm1', title: 'T', brideName: 'B', groomName: 'G', date: '2099-01-01', createdAt: '', updatedAt: '' };

  it('gives a guest their own family as myFamily', async () => {
    asGuestOf('f1');
    ddbMock.on(GetCommand, { Key: { PK, SK: 'META' } }).resolves({ Item: marriage });
    ddbMock.on(GetCommand, familyKey('f1')).resolves({ Item: family('f1', 'user-123') });
    const body = parse(await getMarriage(makeEvent({ params: { marriageId: 'm1' } })));
    expect(body.myFamily).toEqual({ familyId: 'f1', name: 'Family f1' });
    expect(body.marriage.role).toBe('head');
    expect(body).not.toHaveProperty('family');
  });

  it('gives the organiser myFamily: null', async () => {
    asOrganiser();
    ddbMock.on(GetCommand, { Key: { PK, SK: 'META' } }).resolves({ Item: marriage });
    const body = parse(await getMarriage(makeEvent({ params: { marriageId: 'm1' } })));
    expect(body.myFamily).toBeNull();
    expect(body.marriage.role).toBe('organiser');
  });
});

describe('who can do what', () => {
  it('someone outside the marriage gets 404, not a hint that it exists', async () => {
    const res = await getMarriage(makeEvent({ params: { marriageId: 'm1' } }));
    expect(res.statusCode).toBe(404);
  });

  it('a guest cannot add families', async () => {
    asGuestOf('f1');
    const res = await createFamily(makeEvent({ body: { name: 'Mehta' }, params: { marriageId: 'm1' } }));
    expect(res.statusCode).toBe(403);
    expect(ddbMock.commandCalls(PutCommand)).toHaveLength(0);
  });

  it('a plain member cannot edit their family', async () => {
    asGuestOf('f1');
    ddbMock.on(GetCommand, familyKey('f1')).resolves({ Item: family('f1', 'first-person') });
    const res = await createPerson(makeEvent({ body: { name: 'Dadi' }, params: p() }));
    expect(res.statusCode).toBe(403);
  });

  it('a head cannot edit another family', async () => {
    asGuestOf('f1');
    ddbMock.on(GetCommand, familyKey('f2')).resolves({ Item: family('f2', 'user-123') });
    const res = await createPerson(makeEvent({ body: { name: 'Dadi' }, params: p({ familyId: 'f2' }) }));
    expect(res.statusCode).toBe(403);
  });
});

describe('families', () => {
  it('organiser adds a family and gets a join code', async () => {
    asOrganiser();
    ddbMock.on(PutCommand).resolves({});
    const res = await createFamily(makeEvent({ body: { name: ' Mehta ' }, params: { marriageId: 'm1' } }));

    expect(res.statusCode).toBe(201);
    const { family: f } = parse(res);
    expect(f.name).toBe('Mehta');
    expect(f.joinCode).toMatch(/^[A-Za-z0-9_-]{16}$/);
    const item = ddbMock.commandCalls(PutCommand)[0]!.args[0].input.Item!;
    expect(item).toMatchObject({ PK, entity: 'Family', GSI1PK: `JOIN#${f.joinCode}`, GSI1SK: 'FAMILY' });
    expect(item).not.toHaveProperty('joinCode');
    // No side sent: saved as an explicit null.
    expect(item.side).toBeNull();
    expect(f.side).toBeNull();
  });

  it.each(['bride', 'groom'])('organiser can set side "%s" when adding a family', async (side) => {
    asOrganiser();
    ddbMock.on(PutCommand).resolves({});
    const res = await createFamily(makeEvent({ body: { name: 'Mehta', side }, params: { marriageId: 'm1' } }));
    expect(res.statusCode).toBe(201);
    expect(parse(res).family.side).toBe(side);
    expect(ddbMock.commandCalls(PutCommand)[0]!.args[0].input.Item!.side).toBe(side);
  });

  it.each([['Bride'], ['both'], [1]])('rejects side %j', async (side) => {
    asOrganiser();
    const res = await createFamily(makeEvent({ body: { name: 'Mehta', side }, params: { marriageId: 'm1' } }));
    expect(res.statusCode).toBe(400);
    expect(parse(res).error.details).toEqual({ side: 'Must be "bride", "groom" or null' });
  });

  it('reports a family saved before side existed as side: null', async () => {
    asOrganiser();
    const { side: _omit, ...old } = { ...family('f1'), side: undefined };
    ddbMock.on(QueryCommand).resolves({ Items: [old] });
    const { families } = parse(await listFamilies(makeEvent({ params: { marriageId: 'm1' } })));
    expect(families[0].side).toBeNull();
  });

  it('organiser sees every family with its head, people and close flag from one query', async () => {
    asOrganiser();
    ddbMock.on(QueryCommand).resolves({
      Items: [
        { PK, SK: 'META', entity: 'Marriage' },
        family('f2'),
        { ...family('f1', 'u-ravi'), close: true },
        { PK, SK: 'PERSON#f1#p2', entity: 'Person', familyId: 'f1', personId: 'p2', name: 'Dadi', elder: true, wheelchair: true, createdAt: '2' },
        { PK, SK: 'PERSON#f1#p1', entity: 'Person', familyId: 'f1', personId: 'p1', name: 'Ravi', elder: false, wheelchair: false, userId: 'u-ravi', createdAt: '1' },
        { PK, SK: 'REL#f1#f2', entity: 'Relation', familyA: 'f1', familyB: 'f2', type: 'dislike' },
      ],
    });

    const { families } = parse(await listFamilies(makeEvent({ params: { marriageId: 'm1' } })));

    expect(ddbMock.commandCalls(QueryCommand)).toHaveLength(1);
    expect(families.map((f: { familyId: string }) => f.familyId)).toEqual(['f1', 'f2']);
    expect(families[0]).toMatchObject({
      joinCode: 'code-f1',
      head: { personId: 'p1', name: 'Ravi' },
      close: true,
    });
    expect(families[0].people).toEqual([
      expect.objectContaining({ personId: 'p1', hasAccount: true }),
      expect.objectContaining({ personId: 'p2', elder: true, wheelchair: true, hasAccount: false }),
    ]);
    expect(families[0].people[0]).not.toHaveProperty('userId');
    expect(families[1]).toMatchObject({ head: null, people: [], close: false });
    expect(families[0]).not.toHaveProperty('clashesWith');
  });
});

describe('rsvp', () => {
  const list = (query?: Record<string, string>) =>
    listFamilies({ ...makeEvent({ params: { marriageId: 'm1' } }), queryStringParameters: query });
  const person = (familyId: string, id: string) => ({ PK, SK: `PERSON#${familyId}#${id}`, entity: 'Person', familyId, personId: id, name: id, elder: false, wheelchair: false, createdAt: id });

  beforeEach(() => {
    asOrganiser();
    ddbMock.on(QueryCommand).resolves({
      Items: [
        { ...family('f1', 'u-ravi'), rsvp: 'yes' },                       // joined, coming
        { ...family('f2', 'u-mehta'), rsvp: 'no', createdAt: '2026-12-18T00:00:03.000Z' }, // joined, not coming
        { ...family('f3'), createdAt: '2026-12-18T00:00:04.000Z' },       // nobody joined, old item without rsvp
        person('f1', 'p1'), person('f1', 'p2'), person('f2', 'p3'),
      ],
    });
  });

  it('new families start at rsvp "yes"', async () => {
    ddbMock.on(PutCommand).resolves({});
    const res = await createFamily(makeEvent({ body: { name: 'Mehta' }, params: { marriageId: 'm1' } }));
    expect(parse(res).family).toMatchObject({ rsvp: 'yes', joined: false });
    expect(ddbMock.commandCalls(PutCommand)[0]!.args[0].input.Item!.rsvp).toBe('yes');
  });

  it('without filters returns every family, with rsvp and joined', async () => {
    const body = parse(await list());
    expect(body.families.map((f: any) => [f.familyId, f.rsvp, f.joined])).toEqual([
      ['f1', 'yes', true],
      ['f2', 'no', true],
      ['f3', 'yes', false],
    ]);
    expect(body.summary).toEqual({ families: 3, people: 3 });
  });

  it('?joined=true&rsvp=yes returns families that joined and are coming', async () => {
    const body = parse(await list({ joined: 'true', rsvp: 'yes' }));
    expect(body.families.map((f: any) => f.familyId)).toEqual(['f1']);
    expect(body.summary).toEqual({ families: 1, people: 2 });
  });

  it('?rsvp=no returns families that are not coming', async () => {
    const body = parse(await list({ rsvp: 'no' }));
    expect(body.families.map((f: any) => f.familyId)).toEqual(['f2']);
  });

  it('rejects bad filter values', async () => {
    const res = await list({ rsvp: 'Yes', joined: 'yes' });
    expect(res.statusCode).toBe(400);
    expect(parse(res).error.details).toEqual({ rsvp: 'Must be "yes" or "no"', joined: 'Must be "true" or "false"' });
  });

  it('head can say the family is not coming', async () => {
    ddbMock.reset();
    process.env.TABLE_NAME = 'test-table';
    ddbMock.on(GetCommand).resolves({});
    asGuestOf('f1');
    ddbMock.on(GetCommand, familyKey('f1')).resolves({ Item: family('f1', 'user-123') });
    ddbMock.on(UpdateCommand).resolves({ Attributes: { ...family('f1', 'user-123'), rsvp: 'no' } });
    const res = await updateFamily(makeEvent({ body: { rsvp: 'no' }, params: p() }));
    expect(res.statusCode).toBe(200);
    expect(parse(res).family.rsvp).toBe('no');
    expect(ddbMock.commandCalls(UpdateCommand)[0]!.args[0].input.ExpressionAttributeValues![':rsvp']).toBe('no');
  });

  it('rsvp must be "yes" or "no"', async () => {
    ddbMock.reset();
    process.env.TABLE_NAME = 'test-table';
    ddbMock.on(GetCommand).resolves({});
    asGuestOf('f1');
    ddbMock.on(GetCommand, familyKey('f1')).resolves({ Item: family('f1', 'user-123') });
    const res = await updateFamily(makeEvent({ body: { rsvp: 'maybe' }, params: p() }));
    expect(res.statusCode).toBe(400);
    expect(parse(res).error.details).toEqual({ rsvp: 'Must be "yes" or "no"' });
  });
});

describe('PUT /marriages/{marriageId}/families/{familyId}', () => {
  const edit = (body: unknown) => updateFamily(makeEvent({ body, params: p() }));

  beforeEach(() => {
    asGuestOf('f1');
    ddbMock.on(GetCommand, familyKey('f1')).resolves({ Item: family('f1', 'user-123') });
  });

  it('head sets the side', async () => {
    ddbMock.on(UpdateCommand).resolves({ Attributes: { ...family('f1', 'user-123'), side: 'groom' } });
    const res = await edit({ side: 'groom' });
    expect(res.statusCode).toBe(200);
    expect(parse(res).family.side).toBe('groom');
    const input = ddbMock.commandCalls(UpdateCommand)[0]!.args[0].input;
    expect(input.UpdateExpression).toBe('SET #side = :side, #updatedAt = :updatedAt');
    expect(input.ExpressionAttributeValues![':side']).toBe('groom');
  });

  it('side: null clears it', async () => {
    ddbMock.on(UpdateCommand).resolves({ Attributes: { ...family('f1', 'user-123'), side: null } });
    const res = await edit({ side: null });
    expect(res.statusCode).toBe(200);
    expect(ddbMock.commandCalls(UpdateCommand)[0]!.args[0].input.ExpressionAttributeValues![':side']).toBeNull();
  });

  it('needs at least one field', async () => {
    const res = await edit({});
    expect(res.statusCode).toBe(400);
    expect(ddbMock.commandCalls(UpdateCommand)).toHaveLength(0);
  });

  it('a plain member cannot edit the family', async () => {
    ddbMock.on(GetCommand, familyKey('f1')).resolves({ Item: family('f1', 'someone-else') });
    expect((await edit({ side: 'bride' })).statusCode).toBe(403);
  });
});

describe('people', () => {
  beforeEach(() => {
    asGuestOf('f1');
    ddbMock.on(GetCommand, familyKey('f1')).resolves({ Item: family('f1', 'user-123') });
  });

  it('head adds a person without an account', async () => {
    ddbMock.on(PutCommand).resolves({});
    const res = await createPerson(makeEvent({ body: { name: 'Dadi', elder: true }, params: p() }));
    expect(res.statusCode).toBe(201);
    expect(parse(res).person).toMatchObject({ name: 'Dadi', elder: true, wheelchair: false, hasAccount: false });
  });

  it('rejects a non-boolean flag', async () => {
    const res = await createPerson(makeEvent({ body: { name: 'Dadi', elder: 'yes' }, params: p() }));
    expect(res.statusCode).toBe(400);
    expect(parse(res).error.details).toEqual({ elder: 'Must be true or false' });
  });

  it('head edits only the fields sent', async () => {
    ddbMock.on(GetCommand, { Key: { PK, SK: 'PERSON#f1#p1' } }).resolves({ Item: { personId: 'p1', elder: true, wheelchair: false } });
    ddbMock.on(UpdateCommand).resolves({ Attributes: { personId: 'p1', name: 'Dadi', elder: true, wheelchair: true } });
    const res = await updatePerson(makeEvent({ body: { wheelchair: true }, params: p({ personId: 'p1' }) }));
    expect(res.statusCode).toBe(200);
    const input = ddbMock.commandCalls(UpdateCommand)[0]!.args[0].input;
    expect(input.UpdateExpression).toBe('SET #wheelchair = :wheelchair, #updatedAt = :updatedAt');
    expect(input.Key).toEqual({ PK, SK: 'PERSON#f1#p1' });
  });

  it('editing a missing person returns 404', async () => {
    ddbMock.on(UpdateCommand).rejects(Object.assign(new Error('no'), { name: 'ConditionalCheckFailedException' }));
    const res = await updatePerson(makeEvent({ body: { name: 'X' }, params: p({ personId: 'nope' }) }));
    expect(res.statusCode).toBe(404);
  });

  it('cannot remove someone who joined with an account', async () => {
    ddbMock.on(GetCommand, { Key: { PK, SK: 'PERSON#f1#p1' } }).resolves({ Item: { personId: 'p1', userId: 'u-ravi' } });
    const res = await deletePerson(makeEvent({ params: p({ personId: 'p1' }) }));
    expect(res.statusCode).toBe(409);
    expect(ddbMock.commandCalls(DeleteCommand)).toHaveLength(0);
  });

  it('removes someone the head added', async () => {
    ddbMock.on(GetCommand, { Key: { PK, SK: 'PERSON#f1#p2' } }).resolves({ Item: { personId: 'p2' } });
    ddbMock.on(DeleteCommand).resolves({});
    const res = await deletePerson(makeEvent({ params: p({ personId: 'p2' }) }));
    expect(res.statusCode).toBe(204);
    expect(res.body).toBeUndefined();
  });
});

describe('close flag', () => {
  const edit = (body: unknown) => updateFamily(makeEvent({ body, params: p() }));

  it('organiser marks a close family and sees the flag', async () => {
    asOrganiser();
    ddbMock.on(GetCommand, familyKey('f1')).resolves({ Item: family('f1') });
    ddbMock.on(UpdateCommand).resolves({ Attributes: { ...family('f1'), close: true } });
    const res = await edit({ close: true });
    expect(res.statusCode).toBe(200);
    expect(parse(res).family.close).toBe(true);
    expect(ddbMock.commandCalls(UpdateCommand)[0]!.args[0].input.ExpressionAttributeValues![':close']).toBe(true);
  });

  it('a head cannot set it', async () => {
    asGuestOf('f1');
    ddbMock.on(GetCommand, familyKey('f1')).resolves({ Item: family('f1', 'user-123') });
    const res = await edit({ close: true });
    expect(res.statusCode).toBe(403);
    expect(ddbMock.commandCalls(UpdateCommand)).toHaveLength(0);
  });

  it('a head never sees it', async () => {
    asGuestOf('f1');
    ddbMock.on(GetCommand, familyKey('f1')).resolves({ Item: family('f1', 'user-123') });
    ddbMock.on(UpdateCommand).resolves({ Attributes: { ...family('f1', 'user-123'), close: true, side: 'bride' } });
    const res = await edit({ side: 'bride' });
    expect(res.statusCode).toBe(200);
    expect(parse(res).family).not.toHaveProperty('close');
  });

  it('must be true or false', async () => {
    asOrganiser();
    ddbMock.on(GetCommand, familyKey('f1')).resolves({ Item: family('f1') });
    const res = await edit({ close: 'yes' });
    expect(res.statusCode).toBe(400);
    expect(parse(res).error.details).toEqual({ close: 'Must be true or false' });
  });
});

describe('seating lock', () => {
  const META = { Key: { PK, SK: 'META' } };
  const marriage = { PK, SK: 'META', entity: 'Marriage', marriageId: 'm1', title: 'T', brideName: 'B', groomName: 'G', date: '2099-01-01', createdAt: '', updatedAt: '' };
  const locked = () => ddbMock.on(GetCommand, META).resolves({ Item: { ...marriage, seatingLocked: true } });
  const asHead = () => {
    asGuestOf('f1');
    ddbMock.on(GetCommand, familyKey('f1')).resolves({ Item: { ...family('f1', 'user-123'), rsvp: 'yes' } });
  };
  const isLockedError = (res: { statusCode?: number; body?: string }) => {
    expect(res.statusCode).toBe(409);
    expect(parse(res).error.code).toBe('SEATING_LOCKED');
  };

  it('organiser locks the seating', async () => {
    asOrganiser();
    ddbMock.on(UpdateCommand).resolves({ Attributes: { ...marriage, seatingLocked: true } });
    const res = await lockSeating(makeEvent({ body: { locked: true }, params: { marriageId: 'm1' } }));
    expect(res.statusCode).toBe(200);
    expect(parse(res).marriage).toMatchObject({ seatingLocked: true, role: 'organiser' });
    const input = ddbMock.commandCalls(UpdateCommand)[0]!.args[0].input;
    expect(input.Key).toEqual({ PK, SK: 'META' });
    expect(input.ExpressionAttributeValues![':locked']).toBe(true);
  });

  it('a head cannot lock or unlock it', async () => {
    asHead();
    const res = await lockSeating(makeEvent({ body: { locked: false }, params: { marriageId: 'm1' } }));
    expect(res.statusCode).toBe(403);
    expect(ddbMock.commandCalls(UpdateCommand)).toHaveLength(0);
  });

  it('locked must be true or false', async () => {
    asOrganiser();
    const res = await lockSeating(makeEvent({ body: {}, params: { marriageId: 'm1' } }));
    expect(res.statusCode).toBe(400);
    expect(parse(res).error.details).toEqual({ locked: 'Required' });
  });

  it('the marriage says whether it is locked', async () => {
    asOrganiser();
    locked();
    expect(parse(await getMarriage(makeEvent({ params: { marriageId: 'm1' } }))).marriage.seatingLocked).toBe(true);
  });

  it('while locked a head cannot add or remove people', async () => {
    asHead();
    locked();
    isLockedError(await createPerson(makeEvent({ body: { name: 'Chacha' }, params: p() })));
    isLockedError(await deletePerson(makeEvent({ params: p({ personId: 'p2' }) })));
    expect(ddbMock.commandCalls(PutCommand)).toHaveLength(0);
    expect(ddbMock.commandCalls(DeleteCommand)).toHaveLength(0);
  });

  it('while locked a head cannot change RSVP, but may resend the same one', async () => {
    asHead();
    locked();
    isLockedError(await updateFamily(makeEvent({ body: { rsvp: 'no' }, params: p() })));
    ddbMock.on(UpdateCommand).resolves({ Attributes: { ...family('f1', 'user-123'), rsvp: 'yes', name: 'Sharma' } });
    expect((await updateFamily(makeEvent({ body: { name: 'Sharma', rsvp: 'yes' }, params: p() }))).statusCode).toBe(200);
  });

  it('while locked a head can fix a name but not change elder or wheelchair', async () => {
    asHead();
    locked();
    ddbMock.on(GetCommand, { Key: { PK, SK: 'PERSON#f1#p1' } }).resolves({ Item: { personId: 'p1', elder: false, wheelchair: false } });
    ddbMock.on(UpdateCommand).resolves({ Attributes: { personId: 'p1', name: 'Dadi ji', elder: false, wheelchair: false } });
    const edit = (body: unknown) => updatePerson(makeEvent({ body, params: p({ personId: 'p1' }) }));
    expect((await edit({ name: 'Dadi ji' })).statusCode).toBe(200);
    expect((await edit({ name: 'Dadi ji', elder: false, wheelchair: false })).statusCode).toBe(200);
    isLockedError(await edit({ elder: true }));
  });

  it('the organiser can still change people while locked', async () => {
    asOrganiser();
    locked();
    ddbMock.on(GetCommand, familyKey('f1')).resolves({ Item: family('f1', 'someone') });
    ddbMock.on(PutCommand).resolves({});
    expect((await createPerson(makeEvent({ body: { name: 'Late guest' }, params: p() }))).statusCode).toBe(201);
  });
});
