import { PutCommand } from '@aws-sdk/lib-dynamodb';
import { getFamily, requireFamilyEditor } from '../../lib/access';
import { getUserId } from '../../lib/auth';
import { ddb, keys, tableName } from '../../lib/db';
import { json, parseJsonBody, pathParam, withErrors } from '../../lib/response';
import type { AuthedEvent, ClashItem } from '../../lib/types';
import { FieldErrors, readText } from '../../lib/validate';

/**
 * POST /marriages/{marriageId}/families/{familyId}/clashes — "keep our family apart from that one".
 * Body: { otherFamilyId }. Only this family's head and the organiser can see it.
 * Sending the same clash again is safe.
 */
export const handler = withErrors(async (event: AuthedEvent) => {
  const userId = getUserId(event);
  const marriageId = pathParam(event, 'marriageId');
  const familyId = pathParam(event, 'familyId');
  await requireFamilyEditor(marriageId, familyId, userId);

  const errors = new FieldErrors();
  const otherFamilyId = readText(parseJsonBody(event), 'otherFamilyId', { max: 64, required: true }, errors);
  if (otherFamilyId === familyId) errors.add('otherFamilyId', 'Must be a different family');
  errors.throwIfAny('Invalid clash');
  const toFamilyId = otherFamilyId as string;
  await getFamily(marriageId, toFamilyId);

  const item: ClashItem = {
    PK: keys.marriagePk(marriageId),
    SK: keys.clashSk(familyId, toFamilyId),
    entity: 'Clash',
    marriageId,
    fromFamilyId: familyId,
    toFamilyId,
    createdAt: new Date().toISOString(),
  };
  await ddb.send(new PutCommand({ TableName: tableName(), Item: item }));

  return json(201, { clash: { familyId, otherFamilyId: toFamilyId } });
});
