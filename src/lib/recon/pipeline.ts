import { readOrders, readIncome, readIncomeSummary, readAdjustments } from './readers';
import {
  filterCompletedOrders, computeOrderTotals, combineOrderLines,
  filterSkuView, computeIncomeAggregates,
} from './transform';
import { leftJoin, unmatched } from './join';
import { buildIncomeCompiled } from './compile';
import { buildProductBreakdown } from './product-breakdown';
import { buildIncomeSummary } from './summary';
import { distinctMonths, missingOrderMonths } from './periods';
import { writeWorkbook } from './writer';
import type { CompiledRow, SummaryRow, ProductBreakdownRow, Reconciliation, UnmatchedRow } from './schema';

export type PipelineResult = {
  previews: { compiled: CompiledRow[]; breakdown: ProductBreakdownRow[]; summary: SummaryRow };
  reconciliation: Reconciliation;
  unmatched: { count: number; rows: UnmatchedRow[] };
  workbook: Buffer;
};

export async function runPipeline(ordersBuf: Buffer, ordersPrevBuf: Buffer, incomeBuf: Buffer): Promise<PipelineResult> {
  const [ordersRaw, ordersPrevRaw, incomeRaw, summaryTab, adjustment] = await Promise.all([
    readOrders(ordersBuf),
    readOrders(ordersPrevBuf),
    readIncome(incomeBuf),
    readIncomeSummary(incomeBuf),
    readAdjustments(incomeBuf),
  ]);

  // An order can appear in both files; the current-month file has its latest status.
  const currentIds = new Set(ordersRaw.map((r) => r.orderId));
  const allOrdersRaw = [...ordersRaw, ...ordersPrevRaw.filter((r) => !currentIds.has(r.orderId))];

  const orders = combineOrderLines(computeOrderTotals(filterCompletedOrders(allOrdersRaw)));
  const income = computeIncomeAggregates(filterSkuView(incomeRaw));
  const merged = leftJoin(income, orders);
  const unmatchedRows = unmatched(merged);
  const compiled = buildIncomeCompiled(merged, adjustment);
  // The breakdown covers what was paid out this month, whichever month it was ordered in.
  // Joining from income already leaves out orders that haven't been paid.
  const matchedRows = merged.filter(
    (r): r is typeof r & Required<Pick<typeof r, 'sku' | 'quantity' | 'totalOrderAmount'>> =>
      r.sku != null && r.quantity != null && r.totalOrderAmount != null,
  ).map((r) => ({
    ...r,
    // Product Price is what Shopee paid on. It is 0 when a row only refunds a sale paid in
    // an earlier month, so neither its revenue nor its units belong to this month.
    quantity: r.productPrice === 0 && r.totalOrderAmount !== 0 ? 0 : r.quantity,
    totalOrderAmount: r.productPrice,
  }));
  const breakdown = buildProductBreakdown(matchedRows, unmatchedRows);
  const attributedReleased = compiled.reduce((sum, r) => sum + r.totalOrderAmount, 0);
  const totalOrderAmount = breakdown.reduce((sum, r) => sum + r.totalOrderAmount, 0);
  const summary: SummaryRow = {
    ...buildIncomeSummary(income, summaryTab, adjustment), totalOrderAmount, attributedReleased,
  };

  const actualReleased = summary.actualReleased;
  const releasedGap = attributedReleased - actualReleased;
  // Negated so a NaN gap is flagged too.
  const flagged = !(Math.abs(releasedGap) <= 0.5);
  const payoutMonths = distinctMonths(filterSkuView(incomeRaw).map((r) => r['Payout Completed Date']));
  const missingMonths = missingOrderMonths(
    payoutMonths, distinctMonths(allOrdersRaw.map((r) => r.createdAt)),
  );
  const reconciliation: Reconciliation = {
    actualReleased,
    attributedReleased,
    releasedGap,
    actualFees: Math.abs(summaryTab.totalExpenses),
    adjustments: adjustment.total,
    flagged,
    payoutMonths,
    missingOrderMonths: missingMonths,
    needsReview: flagged || unmatchedRows.length > 0 || missingMonths.length > 0,
  };

  const unmatchedOut = unmatchedRows.map((r) => ({
    orderId: r.orderId,
    productName: r.productName,
    totalReleased: r.totalReleased,
  }));
  const workbook = await writeWorkbook({ compiled, breakdown, summary, unmatched: unmatchedOut });
  return {
    previews: { compiled, breakdown, summary },
    reconciliation,
    unmatched: { count: unmatchedRows.length, rows: unmatchedOut },
    workbook,
  };
}
