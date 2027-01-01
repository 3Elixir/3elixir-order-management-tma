import { test, expect } from 'vitest';
import { missingOrderMonths, monthOf } from './periods';

test('monthOf reads Shopee date strings and real dates, and ignores junk', () => {
  expect(monthOf('2026-09-21')).toBe('2026-09');
  expect(monthOf('2026-08-01 00:06')).toBe('2026-08');
  expect(monthOf(new Date('2026-10-05T00:00:00Z'))).toBe('2026-10');
  expect(monthOf('-')).toBeNull();
  expect(monthOf(undefined)).toBeNull();
});

test('nothing is missing when orders cover the payout month and the one before', () => {
  expect(missingOrderMonths(['2026-09'], ['2026-08', '2026-09'])).toEqual([]);
});

test('lists the months the order files should have covered', () => {
  expect(missingOrderMonths(['2026-09'], ['2026-09', '2026-10'])).toEqual(['2026-08']);
  expect(missingOrderMonths(['2026-11'], ['2026-08', '2026-09'])).toEqual(['2026-10', '2026-11']);
});

test('the month before January is December of the previous year', () => {
  expect(missingOrderMonths(['2027-01'], ['2027-01'])).toEqual(['2026-12']);
});

test('says nothing when either side has no dates', () => {
  expect(missingOrderMonths([], ['2026-09'])).toEqual([]);
  expect(missingOrderMonths(['2026-09'], [])).toEqual([]);
});
