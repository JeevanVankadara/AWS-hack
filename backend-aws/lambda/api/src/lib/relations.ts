import { batchGetAll, keys } from './db';
import { badRequest, notFound } from './response';
import type { FamilyItem, Relation, RelationItem, RelationType } from './types';
import { FieldErrors, readText, type Body } from './validate';

export const RELATION_TYPES: readonly RelationType[] = ['dislike', 'together'];

/** Sorts two family ids so A–B and B–A are the same relation. Refuses a family paired with itself. */
export function relationPair(familyId: string, otherFamilyId: string): [string, string] {
  if (familyId === otherFamilyId) throw badRequest('A relation needs two different families');
  return familyId < otherFamilyId ? [familyId, otherFamilyId] : [otherFamilyId, familyId];
}

/** Validates the PUT body: { type: "dislike" | "together", note?: string | null }. */
export function readRelationInput(body: Body): { type: RelationType; note: string | null } {
  const errors = new FieldErrors();
  const type = body.type;
  if (typeof type !== 'string' || !(RELATION_TYPES as readonly string[]).includes(type)) {
    errors.add('type', 'Must be "dislike" or "together"');
  }
  const note = readText(body, 'note', { max: 200 }, errors);
  errors.throwIfAny('Invalid relation');
  return { type: type as RelationType, note };
}

/** Reads both families in one request; 404 if either is not in this marriage. */
export async function getFamilyPair(marriageId: string, a: string, b: string): Promise<Map<string, FamilyItem>> {
  const pk = keys.marriagePk(marriageId);
  const found = await batchGetAll<FamilyItem>([{ PK: pk, SK: keys.familySk(a) }, { PK: pk, SK: keys.familySk(b) }]);
  const byId = new Map(found.map((f) => [f.familyId, f]));
  if (!byId.has(a) || !byId.has(b)) throw notFound('Family not found');
  return byId;
}

export function toRelation(item: RelationItem, names: Map<string, string>): Relation {
  return {
    type: item.type,
    familyA: { familyId: item.familyA, name: names.get(item.familyA) ?? '(removed family)' },
    familyB: { familyId: item.familyB, name: names.get(item.familyB) ?? '(removed family)' },
    note: item.note ?? null,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}
