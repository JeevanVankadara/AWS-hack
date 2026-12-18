import { describe, expect, it } from 'vitest';
import { marriageStatus, todayInIndia } from '../src/lib/status';

// 18 Dec 2026, 20:00 UTC = 19 Dec 2026, 01:30 in India.
const lateNightUtc = new Date('2026-12-18T20:00:00Z');

describe('marriageStatus', () => {
  it('uses the date in India, not UTC', () => {
    expect(todayInIndia(lateNightUtc)).toBe('2026-12-19');
  });

  it('is Completed for a past date', () => {
    expect(marriageStatus('2026-12-18', lateNightUtc)).toBe('Completed');
  });

  it('is Ongoing on the wedding day', () => {
    expect(marriageStatus('2026-12-19', lateNightUtc)).toBe('Ongoing');
  });

  it('is Going to happen for a future date', () => {
    expect(marriageStatus('2026-12-20', lateNightUtc)).toBe('Going to happen');
  });
});
