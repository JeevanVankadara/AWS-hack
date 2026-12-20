import { randomUUID } from 'node:crypto';
import { PutCommand } from '@aws-sdk/lib-dynamodb';
import { requireFamilyEditor, requireSeatingOpen } from '../../lib/access';
import { getUserId } from '../../lib/auth';
import { ddb, keys, tableName } from '../../lib/db';
import { toPerson, validatePersonInput } from '../../lib/families';
import { json, parseJsonBody, pathParam, withErrors } from '../../lib/response';
import type { AuthedEvent, PersonItem } from '../../lib/types';

/**
 * POST /marriages/{marriageId}/families/{familyId}/people — the head adds someone without an account.
 * Body: { name, elder?, wheelchair? }. Refused for the head while the seating is locked.
 */
export const handler = withErrors(async (event: AuthedEvent) => {
  const userId = getUserId(event);
  const marriageId = pathParam(event, 'marriageId');
  const familyId = pathParam(event, 'familyId');
  const { member } = await requireFamilyEditor(marriageId, familyId, userId);
  await requireSeatingOpen(marriageId, member);
  const input = validatePersonInput(parseJsonBody(event), false);

  const personId = randomUUID();
  const now = new Date().toISOString();
  const item: PersonItem = {
    PK: keys.marriagePk(marriageId),
    SK: keys.personSk(familyId, personId),
    entity: 'Person',
    marriageId,
    familyId,
    personId,
    name: input.name as string,
    elder: input.elder ?? false,
    wheelchair: input.wheelchair ?? false,
    createdAt: now,
    updatedAt: now,
  };

  await ddb.send(new PutCommand({ TableName: tableName(), Item: item, ConditionExpression: 'attribute_not_exists(PK)' }));

  return json(201, { person: toPerson(item) });
});
