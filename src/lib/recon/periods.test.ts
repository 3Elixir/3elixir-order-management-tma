import { test, expect } from 'vitest';
import { missingOrderMonths, monthOf } from './periods';

test('monthOf reads Shopee date strings and real dates, and ignores junk', () => {
  expect(monthOf('2026-09-21')).toBe('2026-09');
  expect(monthOf('2026-08-01 00:06')).toBe('2026-08');
  expect(monthOf(new Date('2026-10-05T00:00:00Z'))).toBe('2026-10');
  expect(monthOf('-')).toBeNull();
  expect(monthOf(undefined)).toBeNull();
});

test('only months with unmatched payouts and no order file are missing', () => {
  expect(missingOrderMonths(['2026-08', '2026-09'], ['2026-08', '2026-09'])).toEqual([]);
  expect(missingOrderMonths(['2026-08'], ['2026-09', '2026-10'])).toEqual(['2026-08']);
  expect(missingOrderMonths(['2026-12', '2027-01'], ['2026-09'])).toEqual(['2026-12', '2027-01']);
});

test('says nothing when either side has no dates', () => {
  expect(missingOrderMonths([], ['2026-09'])).toEqual([]);
  expect(missingOrderMonths(['2026-09'], [])).toEqual([]);
});
