import { randomUUID } from 'node:crypto';
import { PutCommand } from '@aws-sdk/lib-dynamodb';
import { getUserId } from '../../lib/auth';
import { ddb, keys, tableName } from '../../lib/db';
import { toMarriage } from '../../lib/marriages';
import { badRequest, json, parseJsonBody, withErrors } from '../../lib/response';
import type { AuthedEvent, CreateMarriageInput, MarriageItem } from '../../lib/types';

const LIMITS = { name: 80, title: 120, venue: 120 };
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isRealDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** Validates POST /marriages body. Collects every problem so the form can show them all at once. */
export function validateCreateMarriage(body: Record<string, unknown>): CreateMarriageInput {
  const errors: Record<string, string> = {};

  const text = (field: string, max: number, required: boolean): string | null => {
    const v = body[field];
    if (v === undefined || v === null || (typeof v === 'string' && v.trim() === '')) {
      if (required) errors[field] = 'Required';
      return null;
    }
    if (typeof v !== 'string') {
      errors[field] = 'Must be text';
      return null;
    }
    const t = v.trim();
    if (t.length > max) {
      errors[field] = `Must be at most ${max} characters`;
      return null;
    }
    return t;
  };

  const brideName = text('brideName', LIMITS.name, true);
  const groomName = text('groomName', LIMITS.name, true);
  const title = text('title', LIMITS.title, false);
  const venue = text('venue', LIMITS.venue, false);
  const date = text('date', 10, true);
  if (date !== null && !isRealDate(date)) errors.date = 'Must be a valid date in YYYY-MM-DD format';

  if (Object.keys(errors).length > 0 || !brideName || !groomName || !date) {
    throw badRequest('Invalid marriage details', errors);
  }

  return {
    brideName,
    groomName,
    date,
    venue,
    title: title ?? `${brideName} & ${groomName}`,
  };
}

/** POST /marriages — creates a marriage owned by the signed-in organiser. */
export const handler = withErrors(async (event: AuthedEvent) => {
  const userId = getUserId(event);
  const input = validateCreateMarriage(parseJsonBody(event));

  const marriageId = randomUUID();
  const now = new Date().toISOString();
  const item: MarriageItem = {
    PK: keys.userPk(userId),
    SK: keys.marriageSk(marriageId),
    entity: 'Marriage',
    ownerId: userId,
    marriageId,
    ...input,
    createdAt: now,
    updatedAt: now,
  };

  await ddb.send(
    new PutCommand({
      TableName: tableName(),
      Item: item,
      // Never overwrite an existing item, even on a (practically impossible) UUID clash.
      ConditionExpression: 'attribute_not_exists(PK)',
    }),
  );

  return json(201, { marriage: toMarriage(item) });
});
