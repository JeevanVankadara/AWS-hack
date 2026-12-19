import { keys, queryAll } from '../../lib/db';
import { fromHallItems, HALL_ID, hallKeys, type HallMetaItem, type HallTableItem } from '../../lib/hall';
import { checkPlan, type CheckReport, type SeatRef } from '../../lib/rules';
import type { FamilyItem, PersonItem, RelationItem, TableItem } from '../../lib/types';

/**
 * Rule checker Lambda. Not behind API Gateway: it is invoked directly (later by Step Functions,
 * after the solver, or by the plans API).
 *
 * Event:  { marriageId: string, seats: { [personId]: { table: "T14", seat: 6 } } }
 * Result: { marriageId, checkedAt, ...CheckReport }  (score, valid, relationScore, summary, relations, violations)
 *
 * Bad input throws, so a Step Functions task fails with the message.
 */
export interface CheckEvent {
  marriageId?: unknown;
  seats?: unknown;
}

export type CheckResult = CheckReport & { marriageId: string; checkedAt: string };

export async function handler(event: CheckEvent): Promise<CheckResult> {
  const marriageId = event?.marriageId;
  if (typeof marriageId !== 'string' || marriageId.trim() === '') throw new Error('marriageId is required');
  const seats = readSeats(event.seats);

  const [items, hallItems] = await Promise.all([
    queryAll<TableItem>({
      KeyConditionExpression: 'PK = :pk',
      ExpressionAttributeValues: { ':pk': keys.marriagePk(marriageId) },
    }),
    queryAll<HallMetaItem | HallTableItem>({
      KeyConditionExpression: 'PK = :pk',
      ExpressionAttributeValues: { ':pk': hallKeys.pk(HALL_ID) },
    }),
  ]);
  if (!items.some((i) => i.SK === keys.metaSk)) throw new Error(`Marriage ${marriageId} not found`);
  const hall = fromHallItems(hallItems);
  if (!hall) throw new Error('The hall layout has not been stored yet');

  const report = checkPlan({
    hall,
    families: items.filter((i): i is FamilyItem => i.entity === 'Family'),
    people: items.filter((i): i is PersonItem => i.entity === 'Person'),
    relations: items.filter((i): i is RelationItem => i.entity === 'Relation'),
    seats,
  });
  return { marriageId, checkedAt: new Date().toISOString(), ...report };
}

function readSeats(raw: unknown): Record<string, SeatRef> {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('seats must be an object: { [personId]: { table, seat } }');
  const out: Record<string, SeatRef> = {};
  for (const [personId, ref] of Object.entries(raw as Record<string, unknown>)) {
    const r = ref as { table?: unknown; seat?: unknown } | null;
    if (!r || typeof r.table !== 'string' || typeof r.seat !== 'number') {
      throw new Error(`seats.${personId} must be { table: "T01", seat: 1 }`);
    }
    out[personId] = { table: r.table, seat: r.seat };
  }
  return out;
}
