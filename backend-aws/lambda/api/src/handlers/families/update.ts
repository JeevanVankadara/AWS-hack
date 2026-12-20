import { UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { requireFamilyEditor, requireSeatingOpen } from '../../lib/access';
import { getUserId } from '../../lib/auth';
import { ddb, keys, tableName } from '../../lib/db';
import { readRsvp, readSide, toFamily } from '../../lib/families';
import { badRequest, forbidden, json, parseJsonBody, pathParam, withErrors } from '../../lib/response';
import type { AuthedEvent, FamilyItem } from '../../lib/types';
import { FieldErrors, readBool, readText } from '../../lib/validate';

/**
 * PUT /marriages/{marriageId}/families/{familyId} — the head or organiser edits the family.
 * Body: any of { name, side, rsvp, close }. side is "bride", "groom" or null (null clears it); rsvp is "yes" or "no".
 * close (true/false) marks a close family of the bride or groom; only the organiser may send it.
 * While the seating is locked only the organiser may change rsvp.
 */
export const handler = withErrors(async (event: AuthedEvent) => {
  const userId = getUserId(event);
  const marriageId = pathParam(event, 'marriageId');
  const familyId = pathParam(event, 'familyId');
  const { member, family } = await requireFamilyEditor(marriageId, familyId, userId);
  const isOrganiser = member.role === 'organiser';

  const body = parseJsonBody(event);
  const errors = new FieldErrors();
  const name = readText(body, 'name', { max: 80 }, errors);
  const side = readSide(body, errors);
  const rsvp = readRsvp(body, errors);
  const close = readBool(body, 'close', errors);
  errors.throwIfAny('Invalid family details');
  if (close !== undefined && !isOrganiser) throw forbidden('Only the organiser can mark a close family');
  // Forms resend the current RSVP, so only a real change is refused. Older families count as "yes".
  if (rsvp !== undefined && rsvp !== (family.rsvp ?? 'yes')) await requireSeatingOpen(marriageId, member);

  const changes: Record<string, unknown> = {};
  if (name !== null) changes.name = name;
  if (side !== undefined) changes.side = side;
  if (rsvp !== undefined) changes.rsvp = rsvp;
  if (close !== undefined) changes.close = close;
  if (Object.keys(changes).length === 0) throw badRequest('Send at least one of name, side, rsvp, close');
  changes.updatedAt = new Date().toISOString();

  // "name" is a DynamoDB reserved word, so every field goes through a #placeholder.
  const fields = Object.keys(changes);
  const res = await ddb.send(
    new UpdateCommand({
      TableName: tableName(),
      Key: { PK: keys.marriagePk(marriageId), SK: keys.familySk(familyId) },
      UpdateExpression: `SET ${fields.map((f) => `#${f} = :${f}`).join(', ')}`,
      ConditionExpression: 'attribute_exists(PK)',
      ExpressionAttributeNames: Object.fromEntries(fields.map((f) => [`#${f}`, f])),
      ExpressionAttributeValues: Object.fromEntries(fields.map((f) => [`:${f}`, changes[f]])),
      ReturnValues: 'ALL_NEW',
    }),
  );

  return json(200, { family: toFamily(res.Attributes as FamilyItem, isOrganiser) });
});
