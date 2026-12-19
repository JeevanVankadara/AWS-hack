import { DeleteCommand } from '@aws-sdk/lib-dynamodb';
import { requireOrganiser } from '../../lib/access';
import { getUserId } from '../../lib/auth';
import { ddb, keys, tableName } from '../../lib/db';
import { relationPair } from '../../lib/relations';
import { noContent, pathParam, withErrors } from '../../lib/response';
import type { AuthedEvent } from '../../lib/types';

/**
 * DELETE /marriages/{marriageId}/relations/{familyId}/{otherFamilyId} — organiser only.
 * Removes the pair's relation, whichever type it is. Safe to repeat.
 */
export const handler = withErrors(async (event: AuthedEvent) => {
  const userId = getUserId(event);
  const marriageId = pathParam(event, 'marriageId');
  await requireOrganiser(marriageId, userId);

  const [familyA, familyB] = relationPair(pathParam(event, 'familyId'), pathParam(event, 'otherFamilyId'));
  await ddb.send(
    new DeleteCommand({
      TableName: tableName(),
      Key: { PK: keys.marriagePk(marriageId), SK: keys.relationSk(familyA, familyB) },
    }),
  );
  return noContent();
});
