import { test, expect } from 'vitest';
import ExcelJS from 'exceljs';
import { runPipeline } from './pipeline';
import { ORDERS_REQUIRED, INCOME_REQUIRED } from './schema';
import { round2 } from './round';

// Synthetic workbooks reproducing the shapes found in the Sep-Nov 2026 exports.
type Order = { id: string; product: string; sku: string; price: number; qty: number; created?: string };
type Income = { id: string; product: string; price: number; released: number } & Record<string, unknown>;

const BCRS = 'Beverage Container Return Scheme (BCRS) Deposit';

async function toBuffer(wb: ExcelJS.Workbook): Promise<Buffer> {
  return Buffer.from(await wb.xlsx.writeBuffer());
}

async function ordersFile(rows: Order[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('orders');
  ws.addRow([...ORDERS_REQUIRED, 'Order Creation Date']);
  for (const r of rows) ws.addRow([r.id, r.product, r.sku, r.price, r.qty, 'Completed', r.created]);
  return toBuffer(wb);
}

async function incomeFile(rows: Income[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const summary = wb.addWorksheet('Summary');
  summary.addRow(['3. Total Released Amount', null, null, rows.reduce((s, r) => s + r.released, 0)]);
  const ws = wb.addWorksheet('Income');
  const headers = [...INCOME_REQUIRED, BCRS, 'Payout Completed Date'];
  ws.addRow(['Order Info']);
  ws.addRow(['Order Income']);
  ws.addRow(headers);
  for (const r of rows) {
    const values: Record<string, unknown> = {
      ...r,
      'View By': 'Sku',
      'Order ID': r.id,
      'Product Name': r.product,
      'Product Price': r.price,
      'Total Released Amount (S$)': r.released,
    };
    ws.addRow(headers.map((h) => values[h] ?? 0));
  }
  return toBuffer(wb);
}

async function run(current: Order[], previous: Order[], income: Income[]) {
  return runPipeline(await ordersFile(current), await ordersFile(previous), await incomeFile(income));
}

test('round2 handles values that stringify in exponent notation', () => {
  expect(round2(7e-15)).toBe(0);
  expect(round2(-7e-15)).toBe(0);
  expect(round2(1.005)).toBe(1.01);
  expect(round2(-1.005)).toBe(-1.01);
});

test('a refunded order with float residue does not turn the total into NaN', async () => {
  // 0.3 - (0.1 + 0.2) leaves ~-5.5e-17 for the Refund Timing row
  const res = await run(
    [{ id: 'O1', product: 'P', sku: 'S', price: 0.1, qty: 1 }],
    [],
    [{ id: 'O1', product: 'P', price: 0.1, released: 0.3, 'Refund Amount': 0.2 }],
  );
  expect(res.reconciliation.releasedGap).toBeCloseTo(0, 6);
  expect(res.previews.compiled.some((r) => r.sku === 'RT')).toBe(false);
});

test('BCRS deposit gets its own BD row and closes the released gap', async () => {
  const res = await run(
    [{ id: 'O1', product: 'P', sku: 'S', price: 20, qty: 1 }],
    [],
    [{ id: 'O1', product: 'P', price: 20, released: 22.4, [BCRS]: 2.4 }],
  );
  expect(res.previews.compiled).toContainEqual({
    sku: 'BD', orderId: 'O1', productName: 'BCRS Deposit', quantity: null, totalOrderAmount: 2.4,
  });
  expect(res.reconciliation.releasedGap).toBeCloseTo(0, 6);
});

test('two variants of one product, one income row each, are paired not cross-joined', async () => {
  const res = await run(
    [
      { id: 'O1', product: 'Water', sku: 'W330', price: 38.99, qty: 1 },
      { id: 'O1', product: 'Water', sku: 'W500', price: 39.99, qty: 1 },
    ],
    [],
    [
      { id: 'O1', product: 'Water', price: 39.99, released: 36.99, 'Commission fee (Incl. GST)': -3 },
      { id: 'O1', product: 'Water', price: 38.99, released: 36.99, 'Commission fee (Incl. GST)': -2 },
    ],
  );
  expect(res.reconciliation.releasedGap).toBeCloseTo(0, 6);
  const fees = Object.fromEntries(res.previews.breakdown.map((r) => [r.sku, r.totalFees]));
  expect(fees.W500).toBeCloseTo(-3, 6);
  expect(fees.W330).toBeCloseTo(-2, 6);
});

test('two variants covered by a single income row split its money, not duplicate it', async () => {
  const res = await run(
    [
      { id: 'O1', product: 'Water', sku: 'W330', price: 10, qty: 1 },
      { id: 'O1', product: 'Water', sku: 'W500', price: 20, qty: 1 },
    ],
    [],
    [{ id: 'O1', product: 'Water', price: 30, released: 27, 'Commission fee (Incl. GST)': -3 }],
  );
  expect(res.reconciliation.releasedGap).toBeCloseTo(0, 6);
  expect(res.previews.breakdown.reduce((s, r) => s + r.totalFees, 0)).toBeCloseTo(-3, 6);
});

test('breakdown includes previous-month orders paid this month, but not unpaid orders', async () => {
  const res = await run(
    [
      { id: 'O2', product: 'P', sku: 'S', price: 50, qty: 1 },
      { id: 'O3', product: 'P', sku: 'S', price: 999, qty: 1 },
    ],
    [{ id: 'O1', product: 'P', sku: 'S', price: 30, qty: 1 }],
    [
      { id: 'O1', product: 'P', price: 30, released: 30 },
      { id: 'O2', product: 'P', price: 50, released: 50 },
    ],
  );
  expect(res.previews.breakdown).toHaveLength(1);
  expect(res.previews.breakdown[0]).toMatchObject({ sku: 'S', totalQuantity: 2, totalOrderAmount: 80 });
});

test('repeated lines of one SKU are summed, and an order in both files counts once', async () => {
  const lines: Order[] = [
    { id: 'O1', product: 'Gin', sku: 'G', price: 47, qty: 4 },
    { id: 'O1', product: 'Gin', sku: 'G', price: 47, qty: 6 },
  ];
  const res = await run(lines, lines, [{ id: 'O1', product: 'Gin', price: 470, released: 470 }]);
  expect(res.previews.breakdown[0]).toMatchObject({ sku: 'G', totalQuantity: 10, totalOrderAmount: 470 });
  expect(res.previews.compiled.find((r) => r.sku === 'G')?.quantity).toBe(10);
});

test('a refund of a sale paid in an earlier month is not counted as a new sale', async () => {
  // Shopee reports these with Product Price 0.
  const res = await run(
    [{ id: 'O2', product: 'P', sku: 'S', price: 50, qty: 1 }],
    [{ id: 'O1', product: 'P', sku: 'S', price: 30, qty: 1 }],
    [
      { id: 'O1', product: 'P', price: 0, released: 0, 'Refund Amount': -30 },
      { id: 'O2', product: 'P', price: 50, released: 50 },
    ],
  );
  expect(res.previews.breakdown[0]).toMatchObject({ sku: 'S', totalQuantity: 1, totalOrderAmount: 50 });
});

const AUG: Order = { id: 'O1', product: 'P', sku: 'S', price: 30, qty: 1, created: '2026-08-30 10:00' };
const SEP: Order = { id: 'O2', product: 'P', sku: 'S', price: 50, qty: 1, created: '2026-09-02 10:00' };
const SEP_INCOME: Income[] = [
  { id: 'O1', product: 'P', price: 30, released: 28, 'Commission fee (Incl. GST)': -2, 'Payout Completed Date': '2026-09-03' },
  { id: 'O2', product: 'P', price: 50, released: 47, 'Commission fee (Incl. GST)': -3, 'Payout Completed Date': '2026-09-09' },
];

test('right files need no review, in either order', async () => {
  for (const [a, b] of [[SEP, AUG], [AUG, SEP]] as const) {
    const { reconciliation } = await run([a], [b], SEP_INCOME);
    expect(reconciliation).toMatchObject({ needsReview: false, missingOrderMonths: [], payoutMonths: ['2026-09'] });
  }
});

test('unmatched payouts need review even though the money adds up', async () => {
  const { reconciliation, unmatched } = await run([SEP], [SEP], SEP_INCOME);
  expect(reconciliation.flagged).toBe(false);
  expect(unmatched.count).toBe(1);
  expect(reconciliation).toMatchObject({ needsReview: true, missingOrderMonths: ['2026-08'] });
});

test('Total Order Amount equals the breakdown total, with or without unmatched payouts', async () => {
  for (const prev of [AUG, SEP]) {
    const { previews } = await run([SEP], [prev], SEP_INCOME);
    expect(previews.summary.totalOrderAmount).toBe(80);
    expect(previews.breakdown.reduce((s, r) => s + r.totalOrderAmount, 0)).toBe(80);
    expect(previews.summary.attributedReleased).toBeCloseTo(75, 6);
  }
});
