import { keys } from './db';
import { FieldErrors, readBool, readText, type Body } from './validate';
import type { ClashItem, Family, FamilyItem, Person, PersonInput, PersonItem } from './types';

/** The join code lives only in the family's GSI1PK ("JOIN#<code>"). */
export function joinCodeOf(item: FamilyItem): string {
  return item.GSI1PK.slice(keys.joinPrefix.length);
}

export function toFamily(item: FamilyItem): Family {
  return {
    familyId: item.familyId,
    name: item.name,
    joinCode: joinCodeOf(item),
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

export function toPerson(item: PersonItem): Person {
  return {
    personId: item.personId,
    name: item.name,
    elder: item.elder,
    wheelchair: item.wheelchair,
    hasAccount: Boolean(item.userId),
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

export interface FamilyDetail extends Family {
  /** The person who joined first, or null if nobody has joined yet. */
  head: { personId: string; name: string } | null;
  people: Person[];
  /** Families this family asked to be kept apart from. */
  clashesWith: string[];
}

/** Puts a family together with its people and the clashes it asked for. */
export function toFamilyDetail(family: FamilyItem, people: PersonItem[], clashes: ClashItem[]): FamilyDetail {
  const own = people
    .filter((p) => p.familyId === family.familyId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const headPerson = family.headUserId ? own.find((p) => p.userId === family.headUserId) : undefined;
  return {
    ...toFamily(family),
    head: headPerson ? { personId: headPerson.personId, name: headPerson.name } : null,
    people: own.map(toPerson),
    clashesWith: clashes.filter((c) => c.fromFamilyId === family.familyId).map((c) => c.toFamilyId),
  };
}

/** Validates a person body. With partial = true every field is optional (for editing). */
export function validatePersonInput(body: Body, partial: boolean): PersonInput {
  const errors = new FieldErrors();
  const name = readText(body, 'name', { max: 80, required: !partial }, errors);
  const elder = readBool(body, 'elder', errors);
  const wheelchair = readBool(body, 'wheelchair', errors);
  errors.throwIfAny('Invalid person details');

  const input: PersonInput = {};
  if (name !== null) input.name = name;
  if (elder !== undefined) input.elder = elder;
  if (wheelchair !== undefined) input.wheelchair = wheelchair;
  return input;
}
