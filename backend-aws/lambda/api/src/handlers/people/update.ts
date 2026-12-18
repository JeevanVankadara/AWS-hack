import { UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { requireFamilyEditor } from '../../lib/access';
import { getUserId } from '../../lib/auth';
import { ddb, isConditionFailure, keys, tableName } from '../../lib/db';
import { toPerson, validatePersonInput } from '../../lib/families';
import { badRequest, json, notFound, parseJsonBody, pathParam, withErrors } from '../../lib/response';
import type { AuthedEvent, PersonItem } from '../../lib/types';

/**
 * PUT /marriages/{marriageId}/families/{familyId}/people/{personId} — the head edits a person.
 * Body: any of { name, elder, wheelchair }. Works for people with and without accounts.
 */
export const handler = withErrors(async (event: AuthedEvent) => {
  const userId = getUserId(event);
  const marriageId = pathParam(event, 'marriageId');
  const familyId = pathParam(event, 'familyId');
  const personId = pathParam(event, 'personId');
  await requireFamilyEditor(marriageId, familyId, userId);

  const input = validatePersonInput(parseJsonBody(event), true);
  const fields = Object.entries(input);
  if (fields.length === 0) throw badRequest('Send at least one of name, elder, wheelchair');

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
