import { randomUUID } from 'node:crypto';
import { PutCommand, QueryCommand, TransactWriteCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { getMember, isSeatingLocked } from '../../lib/access';
import { getUserId } from '../../lib/auth';
import { ddb, GSI1, isConditionFailure, keys, tableName } from '../../lib/db';
import { conflict, json, notFound, parseJsonBody, pathParam, withErrors } from '../../lib/response';
import type { AuthedEvent, FamilyItem, MemberItem, PersonItem, ProfileItem } from '../../lib/types';
import { FieldErrors, readText } from '../../lib/validate';

/** A person can be in only one family per marriage, and the organiser cannot join as a guest. */
function checkExisting(member: MemberItem, family: FamilyItem): void {
  if (member.role === 'organiser') throw conflict('You are the organiser of this marriage');
  if (member.familyId !== family.familyId) throw conflict('You have already joined another family in this marriage');
}

/**
 * POST /join/{code} — a signed-in user joins the family behind the link.
 * Body: { name }. The first person to join becomes the family's head.
 * Calling it again for the same family is safe and changes nothing.
 * While the seating is locked the user still joins (to see the family's seats), but no seat is added
 * for them: the reply says seatAdded: false.
 */
export const handler = withErrors(async (event: AuthedEvent) => {
  const userId = getUserId(event);
  const code = pathParam(event, 'code');

  const errors = new FieldErrors();
  const name = readText(parseJsonBody(event), 'name', { max: 80, required: true }, errors);
  errors.throwIfAny('Invalid details');

  const found = await ddb.send(
    new QueryCommand({
      TableName: tableName(),
      IndexName: GSI1,
      KeyConditionExpression: 'GSI1PK = :pk',
      ExpressionAttributeValues: { ':pk': keys.joinGsi(code) },
    }),
  );
  const family = found.Items?.[0] as FamilyItem | undefined;
  if (!family || family.entity !== 'Family') throw notFound('This join link is not valid');

  const { marriageId, familyId } = family;
  const pk = keys.marriagePk(marriageId);
  const now = new Date().toISOString();

  const [existing, locked] = await Promise.all([getMember(marriageId, userId), isSeatingLocked(marriageId)]);
  let seatAdded = false;
  if (existing) {
    checkExisting(existing, family);
  } else {
    const member: MemberItem = {
      PK: pk,
      SK: keys.memberSk(userId),
      entity: 'Member',
      marriageId,
      userId,
      role: 'guest',
      familyId,
      GSI1PK: keys.userPk(userId),
      GSI1SK: keys.marriageGsiSk(marriageId),
      joinedAt: now,
    };
    const personId = randomUUID();
    const person: PersonItem = {
      PK: pk,
      SK: keys.personSk(familyId, personId),
      entity: 'Person',
      marriageId,
      familyId,
      personId,
      name: name as string,
      elder: false,
      wheelchair: false,
      userId,
      createdAt: now,
      updatedAt: now,
    };
    const memberPut = { Put: { TableName: tableName(), Item: member, ConditionExpression: 'attribute_not_exists(PK)' } };
    try {
      await ddb.send(
        new TransactWriteCommand({
          TransactItems: locked ? [memberPut] : [memberPut, { Put: { TableName: tableName(), Item: person } }],
        }),
      );
      seatAdded = !locked;
    } catch (err) {
      // Two joins at the same moment: the other one won. Treat it like "already joined".
      if (!isConditionFailure(err)) throw err;
      const again = await getMember(marriageId, userId);
      if (!again) throw err;
      checkExisting(again, family);
    }
  }

  // Give new users an "attendant" profile. An existing profile (e.g. an organiser's) is left alone.
  const profile: ProfileItem = {
    PK: keys.userPk(userId),
    SK: keys.profileSk,
    entity: 'User',
    userId,
    userType: 'attendant',
    createdAt: now,
    updatedAt: now,
  };
  try {
    await ddb.send(new PutCommand({ TableName: tableName(), Item: profile, ConditionExpression: 'attribute_not_exists(PK)' }));
  } catch (err) {
    if (!isConditionFailure(err)) throw err;
  }

  // First joiner becomes head. if_not_exists is atomic, so two people joining at once cannot both win.
  const updated = await ddb.send(
    new UpdateCommand({
      TableName: tableName(),
      Key: { PK: pk, SK: keys.familySk(familyId) },
      UpdateExpression: 'SET headUserId = if_not_exists(headUserId, :me)',
      ConditionExpression: 'attribute_exists(PK)',
      ExpressionAttributeValues: { ':me': userId },
      ReturnValues: 'ALL_NEW',
    }),
  );
  const isHead = (updated.Attributes as FamilyItem | undefined)?.headUserId === userId;

  return json(existing ? 200 : 201, {
    marriageId,
    family: { familyId, name: family.name },
    role: isHead ? 'head' : 'member',
    seatAdded,
  });
});
