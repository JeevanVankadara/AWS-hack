import { DeleteCommand } from '@aws-sdk/lib-dynamodb';
import { requireFamilyEditor } from '../../lib/access';
import { getUserId } from '../../lib/auth';
import { ddb, keys, tableName } from '../../lib/db';
import { noContent, pathParam, withErrors } from '../../lib/response';
import type { AuthedEvent } from '../../lib/types';

/** DELETE /marriages/{marriageId}/families/{familyId}/clashes/{otherFamilyId} — remove a clash. */
export const handler = withErrors(async (event: AuthedEvent) => {
  const userId = getUserId(event);
  const marriageId = pathParam(event, 'marriageId');
  const familyId = pathParam(event, 'familyId');
  const otherFamilyId = pathParam(event, 'otherFamilyId');
  await requireFamilyEditor(marriageId, familyId, userId);

  await ddb.send(
    new DeleteCommand({
      TableName: tableName(),
      Key: { PK: keys.marriagePk(marriageId), SK: keys.clashSk(familyId, otherFamilyId) },
    }),
  );
  return noContent();
});
