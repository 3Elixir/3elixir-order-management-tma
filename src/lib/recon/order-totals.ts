import type { IncomeRow } from './schema';
import { MONEY_FIELDS } from './schema';
import { round2 } from './round';

type Field = (typeof MONEY_FIELDS)[number];

// Everything that makes up a payout. For a correct order these sum to totalReleased.
const COMPONENTS = MONEY_FIELDS.filter((f) => f !== 'totalReleased');

const sumOf = (rows: IncomeRow[], f: Field) => rows.reduce((s, r) => s + r[f], 0);
const differs = (a: number, b: number) => Math.abs(a - b) > 0.005;

export const compareMoney = (a: IncomeRow, b: IncomeRow) =>
  MONEY_FIELDS.reduce((c, f) => c || a[f] - b[f], 0);

const gapOf = (r: IncomeRow) => r.totalReleased - COMPONENTS.reduce((s, f) => s + r[f], 0);

// Order rows mention lost-parcel compensation even when it is paid as an adjustment instead.
// Count it here only if the order's payout includes it, or it would be counted twice.
function dropCompensationPaidElsewhere(order: IncomeRow): IncomeRow {
  const withoutIt = { ...order, lostCompensation: 0 };
  return differs(gapOf(withoutIt), 0) ? order : withoutIt;
}

// Shopee lists each order twice: one Order row, which adds up to the payout and to its
// Summary tab, and one Sku row per product, which doesn't always. Sku rows can show the price
// after refunds and fees a few cents short. Keep the products, but take the money from the
// Order row.
export function applyOrderTotals(skuRows: IncomeRow[], orderRows: IncomeRow[]): IncomeRow[] {
  const orders = new Map(orderRows.map((o) => [o.orderId, dropCompensationPaidElsewhere(o)]));
  const out = skuRows.map((r) => ({ ...r }));
  const byOrder = new Map<string, IncomeRow[]>();
  for (const r of out) byOrder.set(r.orderId, [...(byOrder.get(r.orderId) ?? []), r]);

  for (const [orderId, rows] of byOrder) {
    const order = orders.get(orderId);
    if (!order) continue;
    if (differs(sumOf(rows, 'productPrice'), order.productPrice)) {
      const beforeRefunds = rows.reduce((s, r) => s + r.productPrice - r.refundAmount, 0);
      if (!differs(beforeRefunds, order.productPrice)) {
        for (const r of rows) r.productPrice = round2(r.productPrice - r.refundAmount);
      }
    }
    for (const f of MONEY_FIELDS) spread(rows, f, order[f] - sumOf(rows, f));
  }
  return out;
}

// Share a leftover between products: by what each already has in that field, else by price.
function spread(rows: IncomeRow[], f: Field, leftover: number): void {
  if (!differs(leftover, 0)) return;
  const sorted = [...rows].sort(
    (a, b) => compareMoney(a, b) || (a.productName < b.productName ? -1 : a.productName > b.productName ? 1 : 0),
  );
  const weights = [f, 'productPrice' as const]
    .map((w) => sorted.map((r) => Math.abs(r[w])))
    .find((ws) => ws.some((w) => w > 0)) ?? sorted.map(() => 1);
  const total = weights.reduce((s, w) => s + w, 0);
  let left = leftover;
  sorted.forEach((r, i) => {
    const part = i === sorted.length - 1 ? left : round2((leftover * weights[i]!) / total);
    left -= part;
    r[f] = round2(r[f] + part);
  });
}

// Orders whose lines don't add up to what was paid. Checked one by one so that two mistakes
// can't cancel out.
export function ordersNotAddingUp(rows: IncomeRow[]): string[] {
  const gaps = new Map<string, number>();
  for (const r of rows) {
    gaps.set(r.orderId, (gaps.get(r.orderId) ?? 0) + gapOf(r));
  }
  // Negated so NaN counts as a mismatch.
  return [...gaps].filter(([, gap]) => !(Math.abs(gap) <= 0.005)).map(([orderId]) => orderId);
}
