import type { OrderRow, IncomeRow, MergedRow } from './schema';
import { round2 } from './round';

const key = (orderId: string, productName: string) => `${orderId}\u0000${productName}`;

const MONEY_FIELDS = [
  'productPrice', 'bcrsDeposit', 'refundAmount', 'totalReleased', 'totalShippingFee',
  'commissionFee', 'transactionFee', 'vouchersAndRebates', 'lostCompensation', 'serviceFee',
] as const satisfies readonly (keyof IncomeRow)[];

function groupBy<T>(rows: T[], keyOf: (r: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const r of rows) {
    const k = keyOf(r);
    const existing = map.get(k);
    if (existing) existing.push(r);
    else map.set(k, [r]);
  }
  return map;
}

function closest<T>(candidates: T[], distance: (c: T) => number): T {
  return candidates.reduce((best, c) => (distance(c) < distance(best) ? c : best));
}

// The income file carries no SKU, so variants of one product share a join key. Pair each
// income row with the order line nearest in price; spare lines go to their nearest row.
function pairByPrice(income: IncomeRow[], orders: OrderRow[]): Map<IncomeRow, OrderRow[]> {
  const pairs = new Map<IncomeRow, OrderRow[]>(income.map((i) => [i, []]));
  const remaining = [...orders];
  for (const i of income) {
    if (remaining.length === 0) break;
    const line = closest(remaining, (o) => Math.abs(o.totalOrderAmount - i.productPrice));
    remaining.splice(remaining.indexOf(line), 1);
    pairs.get(i)!.push(line);
  }
  for (const o of remaining) {
    pairs.get(closest(income, (i) => Math.abs(o.totalOrderAmount - i.productPrice)))!.push(o);
  }
  return pairs;
}

// Split one income row across its order lines by order amount. The last line takes the
// rounding remainder, so each field still sums to the original value.
function splitAcross(row: IncomeRow, lines: OrderRow[]): MergedRow[] {
  const total = lines.reduce((s, o) => s + o.totalOrderAmount, 0);
  const left: IncomeRow = { ...row };
  return lines.map((o, idx) => {
    const part: IncomeRow = { ...row };
    const share = total > 0 ? o.totalOrderAmount / total : 1 / lines.length;
    for (const f of MONEY_FIELDS) {
      part[f] = idx === lines.length - 1 ? left[f] : round2(row[f] * share);
      left[f] -= part[f];
    }
    return { ...part, sku: o.sku, quantity: o.quantity, totalOrderAmount: o.totalOrderAmount };
  });
}

// Left-join income onto order lines. Every income dollar and every order line appears
// exactly once in the result.
export function leftJoin(income: IncomeRow[], orders: OrderRow[]): MergedRow[] {
  const ordersByKey = groupBy(orders, (o) => key(o.orderId, o.productName));
  const incomeByKey = groupBy(income, (i) => key(i.orderId, i.productName));
  const pairs = new Map<IncomeRow, OrderRow[]>();
  for (const [k, rows] of incomeByKey) {
    for (const [i, lines] of pairByPrice(rows, ordersByKey.get(k) ?? [])) pairs.set(i, lines);
  }
  return income.flatMap((i): MergedRow[] => {
    const lines = pairs.get(i) ?? [];
    if (lines.length > 0) return splitAcross(i, lines);
    // More income rows than order lines: keep the SKU, but don't count the line twice.
    const fallback = ordersByKey.get(key(i.orderId, i.productName))?.[0];
    return [fallback ? { ...i, sku: fallback.sku, quantity: 0, totalOrderAmount: 0 } : { ...i }];
  });
}

export function unmatched(merged: MergedRow[]): MergedRow[] {
  return merged.filter((r) => r.sku == null);
}
