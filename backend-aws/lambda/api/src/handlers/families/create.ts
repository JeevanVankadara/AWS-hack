import { randomBytes, randomUUID } from 'node:crypto';
import { PutCommand } from '@aws-sdk/lib-dynamodb';
import { requireOrganiser } from '../../lib/access';
import { getUserId } from '../../lib/auth';
import { ddb, keys, tableName } from '../../lib/db';
import { readSide, toFamily } from '../../lib/families';
import { json, parseJsonBody, pathParam, withErrors } from '../../lib/response';
import type { AuthedEvent, FamilyItem } from '../../lib/types';
import { FieldErrors, readText } from '../../lib/validate';

/**
 * POST /marriages/{marriageId}/families — organiser adds a family and gets its join code.
 * Body: { name, side? } where side is "bride", "groom" or null.
 * The code is random and hard to guess; the website builds the link from it.
 */
export const handler = withErrors(async (event: AuthedEvent) => {
  const userId = getUserId(event);
  const marriageId = pathParam(event, 'marriageId');
  await requireOrganiser(marriageId, userId);

  const body = parseJsonBody(event);
  const errors = new FieldErrors();
  const name = readText(body, 'name', { max: 80, required: true }, errors);
  const side = readSide(body, errors);
  errors.throwIfAny('Invalid family details');

  const familyId = randomUUID();
  const joinCode = randomBytes(12).toString('base64url');
  const now = new Date().toISOString();
  const item: FamilyItem = {
    PK: keys.marriagePk(marriageId),
    SK: keys.familySk(familyId),
    entity: 'Family',
    marriageId,
    familyId,
    name: name as string,
    // Saved as an explicit null when not sent, so every family has the field.
    side: side ?? null,
    rsvp: 'yes',
    GSI1PK: keys.joinGsi(joinCode),
    GSI1SK: 'FAMILY',
    createdAt: now,
    updatedAt: now,
  };

  await ddb.send(new PutCommand({ TableName: tableName(), Item: item, ConditionExpression: 'attribute_not_exists(PK)' }));

  return json(201, { family: toFamily(item) });
});
