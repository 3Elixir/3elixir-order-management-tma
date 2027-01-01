import { z } from 'zod';
import { monthList } from './periods';

export const summaryStatsSchema = z.object({
  totalOrderAmount: z.number(),
  actualReleased: z.number(),
  commissionFee: z.number(),
  transactionFee: z.number(),
  totalShippingFee: z.number(),
  serviceFee: z.number(),
  adjustments: z.number(),
  uniqueOrders: z.number(),
  skuCount: z.number(),
  compiledRows: z.number(),
  unmatchedCount: z.number(),
  releasedGap: z.number(),
  problems: z.array(z.string()),
  needsReview: z.boolean(),
  payoutMonths: z.array(z.string().regex(/^\d{4}-\d{2}$/)),
  missingOrderMonths: z.array(z.string().regex(/^\d{4}-\d{2}$/)),
});
export type SummaryStats = z.infer<typeof summaryStatsSchema>;

const fmtSGD = (n: number) =>
  new Intl.NumberFormat('en-SG', { style: 'currency', currency: 'SGD', minimumFractionDigits: 2 }).format(n);

const htmlEscape = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Caption for the workbook sent to Telegram. Telegram caps captions at 1024 characters.
export function buildCaption(reconId: string, stats: SummaryStats): string {
  const warnings = [
    stats.missingOrderMonths.length > 0 &&
      `• Order file missing for ${monthList(stats.missingOrderMonths)}`,
    stats.unmatchedCount > 0 &&
      `• ${stats.unmatchedCount} payout${stats.unmatchedCount === 1 ? ' has' : 's have'} no matching order`,
    ...stats.problems.slice(0, 3).map((p) => `• ${htmlEscape(p)}`),
    stats.problems.length > 3 && `• And ${stats.problems.length - 3} more, see the app`,
  ].filter((w): w is string => typeof w === 'string');

  return [
    `📊 <b>ShopeeRecon summary</b>`,
    `<code>${htmlEscape(reconId)}</code>`,
    ``,
    ...(stats.needsReview ? [`⚠️ <b>Needs checking</b>`, ...warnings] : [`✅ Matches Shopee`]),
    ``,
    `<b>Totals</b>`,
    `• Shopee paid: <b>${fmtSGD(stats.actualReleased)}</b>`,
    `• Total order amount (before refunds): ${fmtSGD(stats.totalOrderAmount)}`,
    `• Commission fee: ${fmtSGD(stats.commissionFee)}`,
    `• Transaction fee: ${fmtSGD(stats.transactionFee)}`,
    `• Shipping fee: ${fmtSGD(stats.totalShippingFee)}`,
    `• Service fee: ${fmtSGD(stats.serviceFee)}`,
    `• Adjustments: ${fmtSGD(stats.adjustments)}`,
    ``,
    `<b>Scope</b>`,
    `• Orders: ${stats.uniqueOrders}`,
    `• SKUs: ${stats.skuCount}`,
    `• Compiled rows: ${stats.compiledRows}`,
  ].join('\n');
}
