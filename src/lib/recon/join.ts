import type { OrderRow, IncomeRow, MergedRow } from './schema';
import { MONEY_FIELDS } from './schema';
import { compareMoney } from './order-totals';
import { round2 } from './round';

const key = (orderId: string, productName: string) => `${orderId}\u0000${productName}`;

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

// Sorting first makes every tie below independent of the order rows appear in the file.
const compareLines = (a: OrderRow, b: OrderRow) =>
  a.totalOrderAmount - b.totalOrderAmount ||
  (a.returnedQuantity ?? 0) - (b.returnedQuantity ?? 0) ||
  (a.sku < b.sku ? -1 : a.sku > b.sku ? 1 : 0) ||
  a.quantity - b.quantity;

const MAX_COMBINATIONS = 50_000;

// The income file carries no SKU, so variants of one product share a join key. Give each order
// line to an income row so that prices fit best. When prices tie, prefer giving every row a
// line, and refunded rows the lines the order file says were returned.
function pairLines(income: IncomeRow[], orders: OrderRow[]): Map<IncomeRow, OrderRow[]> {
  const rows = [...income].sort(compareMoney);
  const lines = [...orders].sort(compareLines);
  const pairs = new Map<IncomeRow, OrderRow[]>(rows.map((r) => [r, []]));
  const assign = (choice: number[]) =>
    lines.forEach((line, i) => pairs.get(rows[choice[i]!]!)!.push(line));

  if (rows.length === 1) {
    assign(lines.map(() => 0));
    return pairs;
  }
  if (rows.length ** lines.length > MAX_COMBINATIONS) {
    // Too many to try: biggest line first, to the row with the most price left to cover.
    const left = rows.map((r) => r.productPrice);
    const choice: number[] = [];
    for (let i = lines.length - 1; i >= 0; i--) {
      const best = left.indexOf(Math.max(...left));
      choice[i] = best;
      left[best]! -= lines[i]!.totalOrderAmount;
    }
    assign(choice);
    return pairs;
  }

  let best: { choice: number[]; cost: number; mismatches: number } | null = null;
  const choice = lines.map(() => 0);
  const tryFrom = (i: number): void => {
    if (i < lines.length) {
      for (let r = 0; r < rows.length; r++) {
        choice[i] = r;
        tryFrom(i + 1);
      }
      return;
    }
    let cost = 0;
    let mismatches = 0;
    rows.forEach((row, r) => {
      const mine = lines.filter((_, j) => choice[j] === r);
      cost += (row.productPrice - mine.reduce((s, l) => s + l.totalOrderAmount, 0)) ** 2;
      const returned = mine.some((l) => (l.returnedQuantity ?? 0) > 0);
      if (mine.length === 0 || returned !== (row.refundAmount !== 0)) mismatches++;
    });
    const better =
      !best || cost < best.cost - 1e-6 || (cost <= best.cost + 1e-6 && mismatches < best.mismatches);
    if (better) best = { choice: [...choice], cost, mismatches };
  };
  tryFrom(0);
  if (best) assign((best as { choice: number[] }).choice);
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

// More income rows than order lines, e.g. a refund listed separately. Keep the closest line's
// SKU, but don't count the line twice.
function extraRow(row: IncomeRow, orders: OrderRow[]): MergedRow {
  const amount = row.productPrice || Math.abs(row.refundAmount);
  const distance = (o: OrderRow) => Math.abs(o.totalOrderAmount - amount);
  const line = [...orders].sort((a, b) => distance(a) - distance(b) || compareLines(a, b))[0]!;
  return { ...row, sku: line.sku, quantity: 0, totalOrderAmount: 0 };
}

// Left-join income onto order lines. Every income dollar and every order line appears
// exactly once in the result.
export function leftJoin(income: IncomeRow[], orders: OrderRow[]): MergedRow[] {
  const ordersByKey = groupBy(orders, (o) => key(o.orderId, o.productName));
  const incomeByKey = groupBy(income, (i) => key(i.orderId, i.productName));
  const pairs = new Map<IncomeRow, OrderRow[]>();
  for (const [k, rows] of incomeByKey) {
    for (const [i, lines] of pairLines(rows, ordersByKey.get(k) ?? [])) pairs.set(i, lines);
  }
  return income.flatMap((i): MergedRow[] => {
    const lines = pairs.get(i) ?? [];
    if (lines.length > 0) return splitAcross(i, lines);
    const candidates = ordersByKey.get(key(i.orderId, i.productName));
    return [candidates ? extraRow(i, candidates) : { ...i }];
  });
}

export function unmatched(merged: MergedRow[]): MergedRow[] {
  return merged.filter((r) => r.sku == null);
}
