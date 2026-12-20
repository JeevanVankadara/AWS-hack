import { DeleteCommand } from '@aws-sdk/lib-dynamodb';
import { requireFamilyEditor, requireSeatingOpen } from '../../lib/access';
import { getUserId } from '../../lib/auth';
import { ddb, getItem, keys, tableName } from '../../lib/db';
import { conflict, noContent, notFound, pathParam, withErrors } from '../../lib/response';
import type { AuthedEvent, PersonItem } from '../../lib/types';

/**
 * DELETE /marriages/{marriageId}/families/{familyId}/people/{personId} — the head removes someone
 * they added. People who joined with their own account cannot be removed here.
 * Refused for the head while the seating is locked.
 */
export const handler = withErrors(async (event: AuthedEvent) => {
  const userId = getUserId(event);
  const marriageId = pathParam(event, 'marriageId');
  const familyId = pathParam(event, 'familyId');
  const personId = pathParam(event, 'personId');
  const { member } = await requireFamilyEditor(marriageId, familyId, userId);
  await requireSeatingOpen(marriageId, member);

  const key = { PK: keys.marriagePk(marriageId), SK: keys.personSk(familyId, personId) };
  const person = await getItem<PersonItem>(key);
  if (!person) throw notFound('Person not found');
  if (person.userId) throw conflict('This person joined with their own account and cannot be removed');

  await ddb.send(
    new DeleteCommand({ TableName: tableName(), Key: key, ConditionExpression: 'attribute_not_exists(userId)' }),
  );
  return noContent();
});
