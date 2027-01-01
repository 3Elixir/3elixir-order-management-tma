import { test, expect } from 'vitest';
import { buildCaption, type SummaryStats } from './caption';

const stats: SummaryStats = {
  totalOrderAmount: 34902.39, actualReleased: 28381.37, commissionFee: -3016.19,
  transactionFee: -1133.07, totalShippingFee: -749.32, serviceFee: -1348.77, adjustments: -12.55,
  uniqueOrders: 200, skuCount: 80, compiledRows: 1500, unmatchedCount: 0,
  releasedGap: 0, problems: [], needsReview: false, payoutMonths: ['2026-09'], missingOrderMonths: [],
};

test('caption shows what Shopee paid, every fee and the adjustments', () => {
  const html = buildCaption('R-1', stats);
  for (const s of ['$28,381.37', '$34,902.39', '-$1,348.77', '-$12.55', '-$749.32']) expect(html).toContain(s);
  expect(html).toContain('Matches Shopee');
});

test('caption warns instead of saying it matches when something needs checking', () => {
  const html = buildCaption('R-1', { ...stats, needsReview: true, unmatchedCount: 29, missingOrderMonths: ['2026-08'] });
  expect(html).not.toContain('Matches Shopee');
  expect(html).toContain('29 payouts have no matching order');
  expect(html).toContain('Aug 2026');
});

test('caption stays under the Telegram 1024 character limit', () => {
  const html = buildCaption('R-20270101-104318-4BD8', { ...stats, needsReview: true, unmatchedCount: 263, releasedGap: 12.5, problems: Array.from({ length: 9 }, () => 'x'.repeat(150)), missingOrderMonths: ['2026-10', '2026-11'] });
  expect(html.length).toBeLessThan(1024);
});
