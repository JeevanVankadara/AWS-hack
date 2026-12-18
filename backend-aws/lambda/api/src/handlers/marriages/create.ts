import { randomUUID } from 'node:crypto';
import { TransactWriteCommand } from '@aws-sdk/lib-dynamodb';
import { requireOrganiserAccount } from '../../lib/access';
import { getUserId } from '../../lib/auth';
import { ddb, keys, tableName } from '../../lib/db';
import { toMarriage } from '../../lib/marriages';
import { badRequest, json, parseJsonBody, withErrors } from '../../lib/response';
import type { AuthedEvent, CreateMarriageInput, MarriageItem, MemberItem } from '../../lib/types';
import { FieldErrors, readText, type Body } from '../../lib/validate';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isRealDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** Validates POST /marriages body. Collects every problem so the form can show them all at once. */
export function validateCreateMarriage(body: Body): CreateMarriageInput {
  const errors = new FieldErrors();
  const brideName = readText(body, 'brideName', { max: 80, required: true }, errors);
  const groomName = readText(body, 'groomName', { max: 80, required: true }, errors);
  const title = readText(body, 'title', { max: 120 }, errors);
  const date = readText(body, 'date', { max: 10, required: true }, errors);
  if (date !== null && !isRealDate(date)) errors.add('date', 'Must be a valid date in YYYY-MM-DD format');
  errors.throwIfAny('Invalid marriage details');
  // Unreachable after throwIfAny; narrows the types for TypeScript.
  if (!brideName || !groomName || !date) throw badRequest('Invalid marriage details');

  return { brideName, groomName, date, title: title ?? `${brideName} & ${groomName}` };
}

/**
 * POST /marriages — only an organiser account may create one.
 * Saves the marriage and the organiser's membership together, so neither exists without the other.
 */
export const handler = withErrors(async (event: AuthedEvent) => {
  const userId = getUserId(event);
  await requireOrganiserAccount(userId);
  const input = validateCreateMarriage(parseJsonBody(event));

  const marriageId = randomUUID();
  const now = new Date().toISOString();
  const marriage: MarriageItem = {
    PK: keys.marriagePk(marriageId),
    SK: keys.metaSk,
    entity: 'Marriage',
    marriageId,
    ...input,
    createdAt: now,
    updatedAt: now,
  };
  const member: MemberItem = {
    PK: keys.marriagePk(marriageId),
    SK: keys.memberSk(userId),
    entity: 'Member',
    marriageId,
    userId,
    role: 'organiser',
    GSI1PK: keys.userPk(userId),
    GSI1SK: keys.marriageGsiSk(marriageId),
    joinedAt: now,
  };

  await ddb.send(
    new TransactWriteCommand({
      TransactItems: [
        // Never overwrite an existing marriage, even on a (practically impossible) UUID clash.
        { Put: { TableName: tableName(), Item: marriage, ConditionExpression: 'attribute_not_exists(PK)' } },
        { Put: { TableName: tableName(), Item: member } },
      ],
    }),
  );

  return json(201, { marriage: { ...toMarriage(marriage), role: 'organiser' } });
});
