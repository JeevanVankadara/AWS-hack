import { UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { requireFamilyEditor, requireSeatingOpen } from '../../lib/access';
import { getUserId } from '../../lib/auth';
import { ddb, getItem, isConditionFailure, keys, tableName } from '../../lib/db';
import { toPerson, validatePersonInput } from '../../lib/families';
import { badRequest, json, notFound, parseJsonBody, pathParam, withErrors } from '../../lib/response';
import type { AuthedEvent, PersonItem } from '../../lib/types';

/**
 * PUT /marriages/{marriageId}/families/{familyId}/people/{personId} — the head edits a person.
 * Body: any of { name, elder, wheelchair }. Works for people with and without accounts.
 * While the seating is locked the head can still fix a name, but not change elder or wheelchair.
 */
export const handler = withErrors(async (event: AuthedEvent) => {
  const userId = getUserId(event);
  const marriageId = pathParam(event, 'marriageId');
  const familyId = pathParam(event, 'familyId');
  const personId = pathParam(event, 'personId');
  const { member } = await requireFamilyEditor(marriageId, familyId, userId);

  const input = validatePersonInput(parseJsonBody(event), true);
  const fields = Object.entries(input);
  if (fields.length === 0) throw badRequest('Send at least one of name, elder, wheelchair');
  // Elder and wheelchair needs decide where someone sits; a name fix does not.
  // Forms resend unchanged values, so only a real change is refused.
  if (input.elder !== undefined || input.wheelchair !== undefined) {
    const person = await getItem<PersonItem>({ PK: keys.marriagePk(marriageId), SK: keys.personSk(familyId, personId) });
    if (!person) throw notFound('Person not found');
    const changesNeeds =
      (input.elder !== undefined && input.elder !== Boolean(person.elder)) ||
      (input.wheelchair !== undefined && input.wheelchair !== Boolean(person.wheelchair));
    if (changesNeeds) await requireSeatingOpen(marriageId, member);
  }

  // "name" is a DynamoDB reserved word, so every field goes through a #placeholder.
  const sets = [...fields.map(([f]) => `#${f} = :${f}`), '#updatedAt = :updatedAt'];
  const names = Object.fromEntries([...fields.map(([f]) => [`#${f}`, f]), ['#updatedAt', 'updatedAt']]);
  const values = Object.fromEntries([...fields.map(([f, v]) => [`:${f}`, v]), [':updatedAt', new Date().toISOString()]]);

  try {
    const res = await ddb.send(
      new UpdateCommand({
        TableName: tableName(),
        Key: { PK: keys.marriagePk(marriageId), SK: keys.personSk(familyId, personId) },
        UpdateExpression: `SET ${sets.join(', ')}`,
        ConditionExpression: 'attribute_exists(PK)',
        ExpressionAttributeNames: names,
        ExpressionAttributeValues: values,
        ReturnValues: 'ALL_NEW',
      }),
    );
    return json(200, { person: toPerson(res.Attributes as PersonItem) });
  } catch (err) {
    if (isConditionFailure(err)) throw notFound('Person not found');
    throw err;
  }
});
