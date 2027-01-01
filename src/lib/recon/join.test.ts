import { test, expect } from 'vitest';
import { leftJoin, unmatched } from './join';
import type { OrderRow, IncomeRow } from './schema';

const orders: OrderRow[] = [
  { orderId: 'O1', productName: 'P1', sku: 'S1', dealPrice: 10, quantity: 2, totalOrderAmount: 20 },
  { orderId: 'O2', productName: 'P2', sku: 'S2', dealPrice: 5, quantity: 1, totalOrderAmount: 5 },
];

const income: IncomeRow[] = [
  {
    orderId: 'O1', productName: 'P1', productPrice: 18, refundAmount: 0, totalReleased: 16,
    totalShippingFee: -2, commissionFee: -1, transactionFee: 0, vouchersAndRebates: 0, lostCompensation: 0,
  },
  {
    orderId: 'OX', productName: 'PX', productPrice: 9, refundAmount: 0, totalReleased: 8,
    totalShippingFee: 0, commissionFee: 0, transactionFee: 0, vouchersAndRebates: 0, lostCompensation: 0,
  },
];

test('leftJoin attaches order fields when (orderId, productName) matches', () => {
  const merged = leftJoin(income, orders);
  expect(merged).toHaveLength(2);
  expect(merged[0].sku).toBe('S1');
  expect(merged[0].quantity).toBe(2);
  expect(merged[0].totalOrderAmount).toBe(20);
});

test('leftJoin keeps income rows with no matching order, with order fields undefined', () => {
  const merged = leftJoin(income, orders);
  expect(merged[1].sku).toBeUndefined();
  expect(merged[1].quantity).toBeUndefined();
  expect(merged[1].totalOrderAmount).toBeUndefined();
});

test('unmatched returns rows without sku', () => {
  const merged = leftJoin(income, orders);
  const u = unmatched(merged);
  expect(u).toHaveLength(1);
  expect(u[0].orderId).toBe('OX');
});

test('leftJoin row order matches input income order', () => {
  const merged = leftJoin(income, orders);
  expect(merged.map((r) => r.orderId)).toEqual(['O1', 'OX']);
});

// Variants of one product share a name, and the income file has no SKU.
const line = (sku: string, price: number, quantity = 1, returnedQuantity = 0): OrderRow =>
  ({ orderId: 'O1', productName: 'P', sku, dealPrice: price, quantity, totalOrderAmount: price * quantity, returnedQuantity });
const paid = (productPrice: number, refundAmount = 0, commissionFee = 0): IncomeRow => ({
  orderId: 'O1', productName: 'P', productPrice, bcrsDeposit: 0, refundAmount,
  totalReleased: productPrice + refundAmount + commissionFee, totalShippingFee: 0, commissionFee,
  transactionFee: 0, vouchersAndRebates: 0, lostCompensation: 0, serviceFee: 0,
});
const perSku = (income: IncomeRow[], lines: OrderRow[]) => {
  const out: Record<string, number[]> = {};
  for (const r of leftJoin(income, lines)) {
    const cur = out[r.sku!] ?? [0, 0, 0, 0];
    out[r.sku!] = [cur[0]! + r.quantity!, cur[1]! + r.productPrice, cur[2]! + r.refundAmount, cur[3]! + r.commissionFee];
  }
  return out;
};

test('discounted variants keep their own price, whichever is listed first', () => {
  const lines = [line('A', 20), line('B', 30)];
  const want = { A: [1, 10, 0, 0], B: [1, 15, 0, 0] };
  expect(perSku([paid(15), paid(10)], lines)).toEqual(want);
  expect(perSku([paid(10), paid(15)], lines)).toEqual(want);
});

test('same-price variants: the refund goes to the one that was returned', () => {
  const income = [paid(10, 0, -1), paid(10, -10)];
  for (const lines of [[line('A', 10), line('B', 10, 1, 1)], [line('B', 10, 1, 1), line('A', 10)]]) {
    expect(perSku(income, lines)).toEqual({ A: [1, 10, 0, -1], B: [1, 10, -10, 0] });
  }
});

test.each([
  ['a separate refund row for one line', [paid(0, -39.96), paid(39.96, 0, -1.52)], [line('A', 9.99, 4)], { A: [4, 39.96, -39.96, -1.52] }],
  ['more income rows than lines', [paid(36.48, 0, -4), paid(69.9), paid(0, -36.48)], [line('S1', 69.9), line('S0', 36.48)], { S0: [1, 36.48, -36.48, -4], S1: [1, 69.9, 0, 0] }],
  ['an odd cent to share', [paid(10)], [line('A', 5), line('B', 5), line('C', 5)], { A: [1, 3.33, 0, 0], B: [1, 3.33, 0, 0], C: [1, 3.34, 0, 0] }],
])('row order does not change the result: %s', (_, income, lines, want) => {
  for (const i of [income, [...income].reverse()]) {
    for (const l of [lines, [...lines].reverse()]) {
      const got = perSku(i, l);
      expect(Object.keys(got).sort()).toEqual(Object.keys(want));
      for (const [sku, values] of Object.entries(want)) values.forEach((v, n) => expect(got[sku]![n]).toBeCloseTo(v, 6));
    }
  }
});

test('an order with too many variants to try every pairing still keeps every dollar and line', () => {
  const lines = Array.from({ length: 9 }, (_, i) => line(`S${i}`, 10 + i));
  const got = leftJoin(lines.map((l) => paid(l.totalOrderAmount)).reverse(), lines);
  expect(got.map((r) => [r.sku, r.productPrice]).sort()).toEqual(lines.map((l) => [l.sku, l.totalOrderAmount]));
});
