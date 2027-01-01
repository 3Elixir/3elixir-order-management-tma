import type { AdjustmentData, IncomeRow, IncomeSummaryTab } from './schema';
import { ordersNotAddingUp } from './order-totals';

const money = (n: number) =>
  `$${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
// Shopee works in whole cents, so anything from a cent up is a real difference. NaN counts.
const differs = (a: number, b: number) => !(Math.abs(a - b) < 0.0099);

// Reasons not to trust the result, in words staff can act on. Empty means everything adds up.
export function findProblems(input: {
  income: IncomeRow[];
  tab: IncomeSummaryTab;
  adjustment: AdjustmentData;
  releasedGap: number;
}): string[] {
  const { income, tab, adjustment, releasedGap } = input;
  const problems: string[] = [];

  if (differs(releasedGap, 0)) {
    problems.push(
      Number.isNaN(releasedGap)
        ? "Our total couldn't be worked out."
        : `Our total is ${money(releasedGap)} ${releasedGap > 0 ? 'more' : 'less'} than Shopee paid.`,
    );
  }

  const orders = ordersNotAddingUp(income);
  if (orders.length > 0) {
    problems.push(
      `${orders.length} order${orders.length === 1 ? " doesn't" : "s don't"} add up to what Shopee paid, such as ${orders[0]}. Shopee may have added a new fee.`,
    );
  }

  const fees: [string, number, number][] = [
    ['Commission', tab.commission, income.reduce((s, r) => s + r.commissionFee, 0)],
    ['Transaction fee', tab.transactionFee, income.reduce((s, r) => s + r.transactionFee, 0)],
    ['Shipping', tab.shippingSubtotal, income.reduce((s, r) => s + r.totalShippingFee, 0)],
    ['Service fee', tab.serviceFee, income.reduce((s, r) => s + r.serviceFee, 0)],
  ];
  for (const [name, listed, added] of fees) {
    if (differs(listed, added)) {
      problems.push(`${name} is ${money(listed)} in Shopee's summary, but its orders add up to ${money(added)}.`);
    }
  }
  const otherFees = tab.totalExpenses - fees.reduce((s, [, listed]) => s + listed, 0);
  if (differs(otherFees, 0)) {
    problems.push(`Shopee's total fees include ${money(otherFees)} that isn't listed here.`);
  }

  if (adjustment.unknownSheets && adjustment.unknownSheets.length > 0) {
    problems.push(`The income file has a sheet we don't read: ${adjustment.unknownSheets.join(', ')}.`);
  }
  return problems;
}
