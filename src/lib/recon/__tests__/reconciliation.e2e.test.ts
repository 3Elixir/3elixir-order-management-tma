import { test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runPipeline } from '../pipeline';

const FX = join(__dirname, 'fixtures');
const buf = (p: string) => readFileSync(join(FX, p));

// income month -> [current orders, previous orders]
const MONTHS: [string, string, string][] = [
  ['2025-11', 'orders/2025-11.xlsx', 'orders/2025-10.xlsx'],
  ['2025-12', 'orders/2025-12.xlsx', 'orders/2025-11.xlsx'],
  ['2026-01', 'orders/2026-01.xlsx', 'orders/2025-12.xlsx'],
  ['2026-02', 'orders/2026-02.xlsx', 'orders/2026-01.xlsx'],
  ['2026-03', 'orders/2026-03.xlsx', 'orders/2026-02.xlsx'],
];

test.each(MONTHS)('reconciliation: %s actualReleased == Summary.TotalReleased + Adjustment', async (m, cur, prev) => {
  const res = await runPipeline(buf(cur), buf(prev), buf(`income/${m}.xlsx`));
  const r = res.reconciliation;
  // Authoritative released must equal Summary + Adjustment, exact.
  // Known per-month actuals (from Shopee Summary tab + Adjustment sheet):
  const expected: Record<string, number> = {
    '2025-11': 118956.28, '2025-12': 95654.92, '2026-01': 36690.44,
    '2026-02': 36046.38, '2026-03': 31368.47,
  };
  expect(r.actualReleased).toBeCloseTo(expected[m], 2);

  // Sums of Shopee's own Order rows, before refunds.
  const sales: Record<string, number> = {
    '2025-11': 138382.27, '2025-12': 111778.97, '2026-01': 43443.14,
    '2026-02': 43463.95, '2026-03': 38626.09,
  };
  expect(res.previews.summary.totalOrderAmount).toBeCloseTo(sales[m], 2);
  expect(r).toMatchObject({ problems: [], needsReview: false });
  expect(r.releasedGap).toBeCloseTo(0, 2);
  const fees = res.previews.breakdown.reduce((s, b) => s + b.totalFees, 0);
  expect(fees).toBeCloseTo(res.previews.summary.totalExpenses, 2);
}, 30000);

test('two equal-price bottles, one returned: fees stay with the one that was kept', async () => {
  const res = await runPipeline(buf('orders/2025-11.xlsx'), buf('orders/2025-10.xlsx'), buf('income/2025-11.xlsx'));
  const find = (sku: string) => res.previews.breakdown.find((b) => b.sku === sku)!;
  expect(find('WBNZ1L').totalQuantity).toBe(8);
  expect(find('WBNZ1L').totalOrderAmount).toBeCloseTo(300.96, 2);
  expect(find('WBNZ1L').totalFees).toBeCloseTo(-84, 2);
  // The returned bottle still counts as sold.
  expect(find('WBNZ500').totalQuantity).toBe(13);
  expect(find('WBNZ500').totalOrderAmount).toBeCloseTo(478.8, 2);
  expect(find('WBNZ500').totalFees).toBeCloseTo(-130.35, 2);
}, 30000);
