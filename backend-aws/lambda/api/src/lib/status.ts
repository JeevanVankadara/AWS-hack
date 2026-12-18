import type { MarriageStatus } from './types';

/** Today's date (YYYY-MM-DD) in India, so the status flips at Indian midnight, not UTC midnight. */
export function todayInIndia(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now);
}

/**
 * Works out the status from the wedding date. It is never stored,
 * so it cannot go out of date.
 */
export function marriageStatus(date: string, now: Date = new Date()): MarriageStatus {
  const today = todayInIndia(now);
  if (date < today) return 'Completed';
  if (date === today) return 'Ongoing';
  return 'Going to happen';
}
