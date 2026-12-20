import { UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { requireOrganiser } from '../../lib/access';
import { getUserId } from '../../lib/auth';
import { ddb, isConditionFailure, keys, tableName } from '../../lib/db';
import { toMarriage } from '../../lib/marriages';
import { json, notFound, parseJsonBody, pathParam, withErrors } from '../../lib/response';
import type { AuthedEvent, MarriageItem } from '../../lib/types';
import { FieldErrors, readBool } from '../../lib/validate';

/**
 * PUT /marriages/{marriageId}/lock — organiser locks or unlocks the seating. Body: { locked: true | false }.
 * While locked, family heads cannot add or remove people, change their RSVP, or change elder/wheelchair
 * needs, so the approved plan stays right. Names can still be corrected, and the organiser can still edit.
 */
export const handler = withErrors(async (event: AuthedEvent) => {
  const userId = getUserId(event);
  const marriageId = pathParam(event, 'marriageId');
  await requireOrganiser(marriageId, userId);

  const errors = new FieldErrors();
  const locked = readBool(parseJsonBody(event), 'locked', errors);
  if (locked === undefined) errors.add('locked', 'Required');
  errors.throwIfAny('Invalid request');

  try {
    const res = await ddb.send(
      new UpdateCommand({
        TableName: tableName(),
        Key: { PK: keys.marriagePk(marriageId), SK: keys.metaSk },
        UpdateExpression: 'SET seatingLocked = :locked, updatedAt = :now',
        ConditionExpression: 'attribute_exists(PK)',
        ExpressionAttributeValues: { ':locked': locked, ':now': new Date().toISOString() },
        ReturnValues: 'ALL_NEW',
      }),
    );
    return json(200, { marriage: { ...toMarriage(res.Attributes as MarriageItem), role: 'organiser' } });
  } catch (err) {
    if (isConditionFailure(err)) throw notFound('Marriage not found');
    throw err;
  }
});
