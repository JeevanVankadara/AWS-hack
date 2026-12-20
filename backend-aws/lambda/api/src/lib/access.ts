import { getItem, keys } from './db';
import { forbidden, notFound, seatingLocked } from './response';
import type { FamilyItem, MarriageItem, MarriageRole, MemberItem, ProfileItem } from './types';

/**
 * Who may do what. Every check reads the table, never the request body,
 * so a user cannot give themselves a role.
 */

export function getMember(marriageId: string, userId: string): Promise<MemberItem | undefined> {
  return getItem<MemberItem>({ PK: keys.marriagePk(marriageId), SK: keys.memberSk(userId) });
}

/** The user's role in a marriage. A guest is "head" if the family's headUserId is theirs. */
export function roleOf(member: MemberItem, family?: FamilyItem): MarriageRole {
  if (member.role === 'organiser') return 'organiser';
  return family?.headUserId === member.userId ? 'head' : 'member';
}

/** Only accounts whose profile says userType "organiser" may create marriages. */
export async function requireOrganiserAccount(userId: string): Promise<void> {
  const profile = await getItem<ProfileItem>({ PK: keys.userPk(userId), SK: keys.profileSk });
  if (profile?.userType !== 'organiser') throw forbidden('Only an organiser can create a marriage');
}

/** The user must be in the marriage. Outsiders get 404 so they cannot tell it exists. */
export async function requireMember(marriageId: string, userId: string): Promise<MemberItem> {
  const member = await getMember(marriageId, userId);
  if (!member) throw notFound('Marriage not found');
  return member;
}

export async function requireOrganiser(marriageId: string, userId: string): Promise<MemberItem> {
  const member = await requireMember(marriageId, userId);
  if (member.role !== 'organiser') throw forbidden('Only the organiser can do this');
  return member;
}

export async function getFamily(marriageId: string, familyId: string): Promise<FamilyItem> {
  const family = await getItem<FamilyItem>({ PK: keys.marriagePk(marriageId), SK: keys.familySk(familyId) });
  if (!family) throw notFound('Family not found');
  return family;
}

/** The organiser, or the head of this family, may edit it. */
export async function requireFamilyEditor(
  marriageId: string,
  familyId: string,
  userId: string,
): Promise<{ member: MemberItem; family: FamilyItem }> {
  const member = await requireMember(marriageId, userId);
  const family = await getFamily(marriageId, familyId);
  const isHead = member.familyId === familyId && family.headUserId === userId;
  if (member.role !== 'organiser' && !isHead) {
    throw forbidden('Only the head of this family or the organiser can do this');
  }
  return { member, family };
}

/** True once the organiser has locked the seating of this marriage. */
export async function isSeatingLocked(marriageId: string): Promise<boolean> {
  const marriage = await getItem<MarriageItem>({ PK: keys.marriagePk(marriageId), SK: keys.metaSk });
  return Boolean(marriage?.seatingLocked);
}

/**
 * A change to who is coming (people added or removed, RSVP, elder/wheelchair needs) is refused while
 * the seating is locked. The organiser is never held back: they can still make late changes themselves.
 */
export async function requireSeatingOpen(marriageId: string, member: MemberItem): Promise<void> {
  if (member.role === 'organiser') return;
  if (await isSeatingLocked(marriageId)) throw seatingLocked();
}
