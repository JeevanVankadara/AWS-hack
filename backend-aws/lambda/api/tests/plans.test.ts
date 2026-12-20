import { beforeEach, describe, expect, it } from 'vitest';
import { mockClient } from 'aws-sdk-client-mock';
import { InvokeCommand, LambdaClient } from '@aws-sdk/client-lambda';
import { DeleteCommand, DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { handler as listPlans } from '../src/handlers/plans/list';
import { handler as generatePlan } from '../src/handlers/plans/generate';
import { handler as approvePlan } from '../src/handlers/plans/approve';
import { handler as deletePlan } from '../src/handlers/plans/delete';
import { makeEvent, parse } from './helpers';

const ddbMock = mockClient(DynamoDBDocumentClient);
const lambdaMock = mockClient(LambdaClient);

const PK = 'MARRIAGE#m1';
const member = (extra: object) => ddbMock.on(GetCommand, { Key: { PK, SK: 'MEMBER#user-123' } }).resolves({ Item: { userId: 'user-123', ...extra } });
const asOrganiser = () => member({ role: 'organiser' });
const asGuest = () => member({ role: 'guest', familyId: 'f1' });
const refused = Object.assign(new Error('no'), { name: 'ConditionalCheckFailedException' });
const params = { marriageId: 'm1', version: '2' };

const plan = (version: number, status: 'draft' | 'approved') => ({
  PK, SK: `PLAN#00000${version}`, entity: 'Plan', marriageId: 'm1', version, status, mode: 'fresh', confidence: 90, createdAt: '2026-12-19T00:00:00.000Z',
  seats: { p1: { table: 'T01', seat: 1 }, p2: { table: 'T02', seat: 1 } },
  reasons: { f1: ['Kept away from the Reddy family'] },
  problems: [{ id: 'x', kind: 'apart', text: 'Sharma and Reddy', table: 'T01', familyId: 'f1' }],
  movedIds: ['p2'],
  check: { score: 90, valid: true, violations: [{ rule: 'R7', kind: 'soft', message: 'Sharma and Reddy dislike each other and sit at neighbouring tables' }] },
});
const stored = (...items: object[]) => {
  ddbMock.on(QueryCommand, { ExpressionAttributeValues: { ':pk': PK, ':prefix': 'PLAN#' } }).resolves({ Items: items as Record<string, unknown>[] });
  ddbMock.on(QueryCommand, { ExpressionAttributeValues: { ':pk': PK, ':prefix': 'PERSON#f1#' } }).resolves({ Items: [{ personId: 'p1' }] });
};

beforeEach(() => {
  ddbMock.reset();
  lambdaMock.reset();
  process.env.TABLE_NAME = 'test-table';
  process.env.SOLVER_FUNCTION = 'solver';
  ddbMock.on(GetCommand).resolves({});
});

describe('GET plans', () => {
  it('gives the organiser the latest approved plan, the draft and the run', async () => {
    asOrganiser();
    stored(plan(1, 'approved'), plan(2, 'approved'), plan(3, 'draft'));
    ddbMock.on(GetCommand, { Key: { PK, SK: 'PLANRUN' } }).resolves({ Item: { runId: 'r1', status: 'done', mode: 'fresh', startedAt: '2026-12-19T00:00:00.000Z', version: 3 } });
    const body = parse(await listPlans(makeEvent({ params })));
    expect(body.plans.map((p: { version: number }) => p.version)).toEqual([2, 3]);
    expect(body.plans[1]).not.toHaveProperty('PK');
    expect(body.plans[1].check).toMatchObject({ score: 90, valid: true });
    expect(body.run).toMatchObject({ status: 'done', version: 3 });
  });

  it('gives a guest only their own family in the approved plan, and nothing private', async () => {
    asGuest();
    stored(plan(1, 'approved'), plan(2, 'draft'));
    const res = await listPlans(makeEvent({ params }));
    const body = parse(res);
    expect(body.plans).toHaveLength(1);
    expect(body.plans[0]).toMatchObject({ version: 1, seats: { p1: { table: 'T01', seat: 1 } }, reasons: {}, problems: [], movedIds: [] });
    expect(body.plans[0].seats).not.toHaveProperty('p2');
    expect(body.plans[0]).not.toHaveProperty('check');
    expect(res.body).not.toContain('Reddy');
  });

  it('never shows a guest a draft', async () => {
    asGuest();
    stored(plan(1, 'draft'));
    expect(parse(await listPlans(makeEvent({ params })))).toEqual({ plans: [], run: null });
  });

  it('reports a run that died as failed', async () => {
    asOrganiser();
    stored();
    ddbMock.on(GetCommand, { Key: { PK, SK: 'PLANRUN' } }).resolves({ Item: { runId: 'r1', status: 'running', mode: 'fresh', startedAt: '2026-01-01T00:00:00.000Z' } });
    expect(parse(await listPlans(makeEvent({ params }))).run.status).toBe('failed');
  });

  it('answers 404 to outsiders', async () => {
    expect((await listPlans(makeEvent({ params }))).statusCode).toBe(404);
  });
});

describe('POST plans', () => {
  const post = (body: unknown) => generatePlan(makeEvent({ body, params }));

  it('starts the solver in the background', async () => {
    asOrganiser();
    const res = await post({ mode: 'adjust' });
    expect(res.statusCode).toBe(202);
    const { run } = parse(res);
    expect(run).toMatchObject({ status: 'running', mode: 'adjust' });
    const call = lambdaMock.commandCalls(InvokeCommand)[0]!.args[0].input;
    expect(call).toMatchObject({ FunctionName: 'solver', InvocationType: 'Event' });
    expect(JSON.parse(call.Payload as string)).toEqual({ marriageId: 'm1', runId: run.runId, mode: 'adjust' });
  });

  it('refuses a second run at the same time', async () => {
    asOrganiser();
    ddbMock.on(PutCommand).rejects(refused);
    expect((await post({ mode: 'fresh' })).statusCode).toBe(409);
    expect(lambdaMock.calls()).toHaveLength(0);
  });

  it('marks the run failed when the solver cannot be started', async () => {
    asOrganiser();
    lambdaMock.on(InvokeCommand).rejects(new Error('down'));
    expect((await post({ mode: 'fresh' })).statusCode).toBe(500);
    expect(ddbMock.commandCalls(UpdateCommand)[0]!.args[0].input.ExpressionAttributeValues).toEqual({ ':failed': 'failed' });
  });

  it('is for the organiser, and checks the mode', async () => {
    asGuest();
    expect((await post({ mode: 'fresh' })).statusCode).toBe(403);
    asOrganiser();
    expect((await post({ mode: 'magic' })).statusCode).toBe(400);
  });
});

describe('approve and delete', () => {
  const approve = (body: unknown = { createdAt: '2026-12-19T00:00:00.000Z' }) => approvePlan(makeEvent({ body, params }));

  it('approves the draft that is on screen', async () => {
    asOrganiser();
    ddbMock.on(UpdateCommand).resolves({ Attributes: plan(2, 'approved') });
    const res = await approve();
    expect(res.statusCode).toBe(200);
    expect(parse(res).plan).toMatchObject({ version: 2, status: 'approved' });
    expect(ddbMock.commandCalls(UpdateCommand)[0]!.args[0].input.Key).toEqual({ PK, SK: 'PLAN#000002' });
  });

  it('refuses to approve a draft that has been replaced', async () => {
    asOrganiser();
    ddbMock.on(UpdateCommand).rejects(refused);
    expect((await approve()).statusCode).toBe(409);
    expect((await approve({})).statusCode).toBe(400);
  });

  it('deletes a draft but not an approved plan', async () => {
    asOrganiser();
    expect((await deletePlan(makeEvent({ params }))).statusCode).toBe(204);
    ddbMock.on(DeleteCommand).rejects(refused);
    expect((await deletePlan(makeEvent({ params }))).statusCode).toBe(409);
  });

  it('is for the organiser only', async () => {
    asGuest();
    expect((await approve()).statusCode).toBe(403);
    expect((await deletePlan(makeEvent({ params }))).statusCode).toBe(403);
  });
});
