import { test, expect } from 'vitest';
import ExcelJS from 'exceljs';
import { runPipeline } from './pipeline';
import { ORDERS_REQUIRED, INCOME_REQUIRED } from './schema';
import { round2 } from './round';

// Synthetic workbooks reproducing the shapes found in the Sep-Nov 2026 exports.
type Order = { id: string; product: string; sku: string; price: number; qty: number; created?: string; returned?: number };
type Income = { id: string; product: string; price: number; released: number } & Record<string, unknown>;

const BCRS = 'Beverage Container Return Scheme (BCRS) Deposit';

async function toBuffer(wb: ExcelJS.Workbook): Promise<Buffer> {
  return Buffer.from(await wb.xlsx.writeBuffer());
}

async function ordersFile(rows: Order[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('orders');
  ws.addRow([...ORDERS_REQUIRED, 'Order Creation Date', 'Returned quantity']);
  for (const r of rows) ws.addRow([r.id, r.product, r.sku, r.price, r.qty, 'Completed', r.created, r.returned ?? 0]);
  return toBuffer(wb);
}

type Opts = {
  // Changes to the order's own row, which otherwise sums its product rows.
  order?: Record<string, Record<string, unknown>>;
  labels?: Record<string, string>;
  adjustments?: { sheet?: string; items: [string, number][] };
  extraHeaders?: string[];
};

const COMMISSION = 'Commission fee (Incl. GST)';
const TRANSACTION = 'Transaction Fee (Incl. Gst)';
const SERVICE = 'Service Fee (incl. GST)';
const SHIPPING = 'Shipping Fee Charged by Logistic Provider';
const REVERSE = 'Reverse Shipping Fee';

async function incomeFile(rows: Income[], opts: Opts = {}): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const headers = [...INCOME_REQUIRED, BCRS, 'Order Creation Date', 'Payout Completed Date', ...(opts.extraHeaders ?? [])];
  const products = rows.map((r): Record<string, unknown> => ({
    ...r, 'View By': 'Sku', 'Order ID': r.id, 'Product Name': r.product,
    'Product Price': r.price, 'Total Released Amount (S$)': r.released,
  }));
  const num = (v: unknown) => (typeof v === 'number' ? v : 0);
  const orders = [...new Set(rows.map((r) => r.id))].map((id): Record<string, unknown> => {
    const mine = products.filter((p) => p['Order ID'] === id);
    const sums = Object.fromEntries(headers.map((h) => [h, mine.reduce((s, p) => s + num(p[h]), 0)]));
    return {
      ...sums, 'View By': 'Order', 'Order ID': id, 'Product Name': '-',
      'Order Creation Date': mine[0]!['Order Creation Date'],
      'Payout Completed Date': mine[0]!['Payout Completed Date'], ...opts.order?.[id],
    };
  });

  const summary = wb.addWorksheet('Summary');
  const total = (...hs: string[]) => orders.reduce((s, o) => s + hs.reduce((t, h) => t + num(o[h]), 0), 0);
  const reverse = -Math.abs(total(REVERSE));
  const label = (l: string) => opts.labels?.[l] ?? l;
  summary.addRow(['2. Total Expenses', null, null, total(COMMISSION, TRANSACTION, SERVICE, SHIPPING) + reverse]);
  summary.addRow(['Shipping Subtotal', null, null, total(SHIPPING) + reverse]);
  for (const h of [COMMISSION, TRANSACTION, SERVICE]) summary.addRow([null, label(h), total(h)]);
  summary.addRow(['3. Total Released Amount', null, null, total('Total Released Amount (S$)')]);

  if (opts.adjustments) {
    const ws = wb.addWorksheet(opts.adjustments.sheet ?? 'Adjustment');
    const sum = opts.adjustments.items.reduce((s, [, amount]) => s + amount, 0);
    ws.addRow(['Total Adjustment Amount', null, null, null, sum]);
    ws.addRow(['Sequence No.', 'Adjustment Complete Date', 'Adjustment Type | Description', 'Adjustment Reason', 'Adjustment Amount', 'Linked Order No.']);
    opts.adjustments.items.forEach(([id, amount], i) => ws.addRow([i + 1, '2026-09-09', 'Others', null, amount, id]));
    ws.addRow(['Total Amount', null, null, null, sum]);
  }

  const ws = wb.addWorksheet('Income');
  ws.addRow(['Order Info']);
  ws.addRow(['Order Income']);
  ws.addRow(headers);
  for (const o of orders) {
    for (const r of [o, ...products.filter((p) => p['Order ID'] === o['Order ID'])]) {
      ws.addRow(headers.map((h) => r[h] ?? 0));
    }
  }
  return toBuffer(wb);
}

async function run(current: Order[], previous: Order[], income: Income[], opts?: Opts) {
  return runPipeline(await ordersFile(current), await ordersFile(previous), await incomeFile(income, opts));
}

test('round2 handles values that stringify in exponent notation', () => {
  expect(round2(7e-15)).toBe(0);
  expect(round2(-7e-15)).toBe(0);
  expect(round2(1.005)).toBe(1.01);
  expect(round2(-1.005)).toBe(-1.01);
});

test('a refunded order with float residue does not turn the total into NaN', async () => {
  const res = await run(
    [{ id: 'O1', product: 'P', sku: 'S', price: 0.1, qty: 1 }],
    [],
    [{ id: 'O1', product: 'P', price: 0.1, released: 0.3, 'Refund Amount': 0.2 }],
  );
  expect(res.reconciliation.releasedGap).toBeCloseTo(0, 6);
  expect(res.reconciliation.needsReview).toBe(false);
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

test('a refunded product counts as sold at its full price, as on the order row', async () => {
  // Product rows can show the price after the refund. Order rows never do.
  const res = await run(
    [{ id: 'O1', product: 'P', sku: 'S', price: 30, qty: 1, returned: 1 }], [],
    [{ id: 'O1', product: 'P', price: 0, released: 0, 'Refund Amount': -30 }],
    { order: { O1: { 'Product Price': 30 } } },
  );
  expect(res.previews.breakdown[0]).toMatchObject({ sku: 'S', totalQuantity: 1, totalOrderAmount: 30 });
  expect(res.previews.compiled.find((r) => r.sku === 'S')).toMatchObject({ quantity: 1, totalOrderAmount: 30 });
  expect(res.reconciliation.needsReview).toBe(false);
});

const AUG: Order = { id: 'O1', product: 'P', sku: 'S', price: 30, qty: 1, created: '2026-08-30 10:00' };
const SEP: Order = { id: 'O2', product: 'P', sku: 'S', price: 50, qty: 1, created: '2026-09-02 10:00' };
const SEP_INCOME: Income[] = [
  { id: 'O1', product: 'P', price: 30, released: 28, 'Commission fee (Incl. GST)': -2, 'Payout Completed Date': '2026-09-03', 'Order Creation Date': '2026-08-30' },
  { id: 'O2', product: 'P', price: 50, released: 47, 'Commission fee (Incl. GST)': -3, 'Payout Completed Date': '2026-09-09', 'Order Creation Date': '2026-09-02' },
];

test('right files need no review, in either order', async () => {
  for (const [a, b] of [[SEP, AUG], [AUG, SEP]] as const) {
    const { reconciliation } = await run([a], [b], SEP_INCOME);
    expect(reconciliation).toMatchObject({ needsReview: false, missingOrderMonths: [], payoutMonths: ['2026-09'] });
  }
});

test('unmatched payouts need review even though the money adds up', async () => {
  const { reconciliation, unmatched } = await run([SEP], [SEP], SEP_INCOME);
  expect(reconciliation.problems).toEqual([]);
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

test('a shop with no orders last month still gets the all-clear', async () => {
  const { reconciliation } = await run([SEP], [], [SEP_INCOME[1]!]);
  expect(reconciliation).toMatchObject({ needsReview: false, missingOrderMonths: [] });
});

test('return shipping is a charge, though product rows print it as positive', async () => {
  const res = await run([SEP], [], [{ id: 'O2', product: 'P', price: 50, released: 44.02, 'Refund Amount': 0, [REVERSE]: 5.98 }], {
    order: { O2: { [REVERSE]: -5.98 } },
  });
  expect(res.previews.breakdown[0]!.totalFees).toBeCloseTo(-5.98, 6);
  expect(res.reconciliation).toMatchObject({ problems: [], needsReview: false });
});

test('fees missing from product rows are filled in from the order row', async () => {
  const res = await run([SEP], [], [{ id: 'O2', product: 'P', price: 50, released: 47, [TRANSACTION]: -2.5 }], {
    order: { O2: { [TRANSACTION]: -3 } },
  });
  expect(res.previews.breakdown[0]!.totalFees).toBeCloseTo(-3, 6);
  expect(res.reconciliation).toMatchObject({ problems: [], needsReview: false });
});

test('lost-parcel compensation paid as an adjustment is counted once', async () => {
  const res = await run([SEP], [], [{ id: 'O2', product: 'P', price: 50, released: 0, 'Refund Amount': -50 }], {
    order: { O2: { 'Lost Compensation': '45.99' } },
    adjustments: { items: [['O2', 45.99]] },
  });
  expect(res.reconciliation).toMatchObject({ actualReleased: 45.99, problems: [], needsReview: false });
  expect(res.previews.compiled.some((r) => r.sku === 'LC')).toBe(false);
});

test('compensation inside the payout is still listed', async () => {
  const res = await run([SEP], [], [{ id: 'O2', product: 'P', price: 50, released: 40, 'Refund Amount': -50, 'Lost Compensation': 40 }]);
  expect(res.previews.compiled).toContainEqual(expect.objectContaining({ sku: 'LC', totalOrderAmount: 40 }));
  expect(res.reconciliation.needsReview).toBe(false);
});

test.each([
  ['an ordinary order', 0],
  ['a refunded order', -10],
])('a fee the tool has never seen is caught on %s', async (_, refund) => {
  const res = await run([SEP], [], [{ id: 'O2', product: 'P', price: 50, released: 45 + refund, 'Refund Amount': refund, 'New Levy': -5 }], {
    extraHeaders: ['New Levy'],
  });
  expect(res.reconciliation.needsReview).toBe(true);
  expect(res.reconciliation.problems.join()).toContain('O2');
});

test('two mistakes that cancel out are both caught', async () => {
  const { reconciliation } = await run([SEP], [AUG], [
    { ...SEP_INCOME[0]!, released: 28 - 3.2 }, { ...SEP_INCOME[1]!, released: 47 + 3.2 },
  ]);
  expect(reconciliation.releasedGap).toBeCloseTo(0, 6);
  expect(reconciliation.problems).toEqual([expect.stringContaining("2 orders don't add up")]);
});

test('a difference of a few cents is not waved through', async () => {
  const { reconciliation } = await run([SEP], [AUG], [SEP_INCOME[0]!, { ...SEP_INCOME[1]!, released: 46.93 }]);
  expect(reconciliation.needsReview).toBe(true);
});

test('a fee Shopee renamed in its summary is caught, not shown as zero', async () => {
  const { reconciliation } = await run([SEP], [AUG], SEP_INCOME, { labels: { [COMMISSION]: 'Platform fee' } });
  expect(reconciliation.problems.join()).toContain('Commission is $0.00');
});

test('adjustments are found under a slightly different sheet name, and unknown sheets are flagged', async () => {
  const items: [string, number][] = [['O2', 12]];
  const renamed = await run([SEP], [AUG], SEP_INCOME, { adjustments: { sheet: 'Adjustments', items } });
  expect(renamed.reconciliation).toMatchObject({ adjustments: 12, needsReview: false });
  const unknown = await run([SEP], [AUG], SEP_INCOME, { adjustments: { sheet: 'Corrections', items } });
  expect(unknown.reconciliation.problems.join()).toContain('Corrections');
});
