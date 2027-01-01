import type { OrderRow, IncomeRow, MergedRow, ProductBreakdownRow } from './schema';

type BreakdownInput = Pick<OrderRow, 'orderId' | 'sku' | 'quantity' | 'totalOrderAmount'> &
  Pick<IncomeRow, 'productName' | 'commissionFee' | 'transactionFee' | 'totalShippingFee' | 'serviceFee'>;

export function buildProductBreakdown(rows: BreakdownInput[], unmatchedRows: MergedRow[] = []): ProductBreakdownRow[] {
  // leftJoin has already split income across variants, so each row's fees are its own.
  const acc = new Map<string, { totalQuantity: number; totalOrderAmount: number; totalFees: number }>();
  for (const r of rows) {
    const cur = acc.get(r.sku) ?? { totalQuantity: 0, totalOrderAmount: 0, totalFees: 0 };
    cur.totalQuantity += r.quantity;
    cur.totalOrderAmount += r.totalOrderAmount;
    cur.totalFees += r.commissionFee + r.transactionFee + r.totalShippingFee + r.serviceFee;
    acc.set(r.sku, cur);
  }

  // Build result. Fees are stored as negative values (Shopee deducts them), so net
  // revenue = order amount + fees (adding the negatives subtracts them from revenue).
  const result: ProductBreakdownRow[] = [...acc.entries()]
    .map(([sku, v]) => ({
      sku,
      totalQuantity: v.totalQuantity,
      revenuePerUnit: v.totalQuantity > 0 ? v.totalOrderAmount / v.totalQuantity : 0,
      totalOrderAmount: v.totalOrderAmount,
      totalFees: v.totalFees,
      netRevenue: v.totalOrderAmount + v.totalFees,
    }))
    .sort((a, b) => (a.sku < b.sku ? -1 : a.sku > b.sku ? 1 : 0));

  // Append income rows that had no matching order, so the totals still equal Shopee's.
  const unmatchedSales = unmatchedRows.reduce((sum, r) => sum + r.productPrice, 0);
  const unmatchedFees = unmatchedRows.reduce(
    (sum, r) => sum + r.commissionFee + r.transactionFee + r.totalShippingFee + r.serviceFee,
    0,
  );
  if (unmatchedFees !== 0 || unmatchedSales !== 0) {
    result.push({
      sku: '(Unmatched)',
      totalQuantity: 0,
      revenuePerUnit: 0,
      totalOrderAmount: unmatchedSales,
      totalFees: unmatchedFees,
      netRevenue: unmatchedSales + unmatchedFees,
    });
  }

  return result;
}
