import type { Marriage, MarriageItem } from './types';

/** Strips DynamoDB keys and internal fields before sending a marriage to the client. */
export function toMarriage(item: MarriageItem): Marriage {
  return {
    marriageId: item.marriageId,
    title: item.title,
    brideName: item.brideName,
    groomName: item.groomName,
    date: item.date,
    venue: item.venue ?? null,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}
