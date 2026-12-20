import { marriageStatus } from './status';
import type { Marriage, MarriageItem } from './types';

/** Strips DynamoDB keys and internal fields before sending a marriage to the client, and adds its status. */
export function toMarriage(item: MarriageItem, now: Date = new Date()): Marriage {
  return {
    marriageId: item.marriageId,
    title: item.title,
    brideName: item.brideName,
    groomName: item.groomName,
    date: item.date,
    status: marriageStatus(item.date, now),
    seatingLocked: Boolean(item.seatingLocked),
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}
