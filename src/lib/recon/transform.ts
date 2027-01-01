import type { OrderRow, IncomeRow } from './schema';
import type { RawOrderRow, RawIncomeRow } from './readers';
import { round2 } from './round';

export function filterCompletedOrders(rows: RawOrderRow[]): RawOrderRow[] {
  return rows.filter((r) => r.orderStatus === 'Completed');
}

export function computeOrderTotals(rows: RawOrderRow[]): OrderRow[] {
  return rows.map(({ orderStatus: _status, createdAt: _created, ...rest }) => ({
    ...rest,
    totalOrderAmount: rest.dealPrice * rest.quantity,
  }));
}

// An order can list one SKU on several lines (e.g. split across price tiers). Shopee
// pays them as one income row, so sum them rather than keeping only the first.
export function combineOrderLines(rows: OrderRow[]): OrderRow[] {
  const acc = new Map<string, OrderRow>();
  for (const r of rows) {
    const k = [r.orderId, r.productName, r.sku].join('\u0000');
    const cur = acc.get(k);
    if (cur) {
      cur.quantity += r.quantity;
      cur.totalOrderAmount += r.totalOrderAmount;
      cur.returnedQuantity = (cur.returnedQuantity ?? 0) + (r.returnedQuantity ?? 0);
    } else {
      acc.set(k, { ...r });
    }
  }
  return [...acc.values()];
}

function num(v: unknown): number {
  if (typeof v === 'number') return v;
  if (v == null) return 0;
  const n = Number(v);
  return Number.isNaN(n) ? 0 : n;
}

export function filterSkuView(rows: RawIncomeRow[]): RawIncomeRow[] {
  return rows.filter((r) => r.viewBy === 'Sku');
}

export function filterOrderView(rows: RawIncomeRow[]): RawIncomeRow[] {
  return rows.filter((r) => r.viewBy === 'Order');
}

export function computeIncomeAggregates(rows: RawIncomeRow[]): IncomeRow[] {
  return rows.map((r) => {
    const totalShippingFee = round2(
      num(r['Shipping Fee Paid by Buyer']) +
        num(r['Shipping Fee Charged by Logistic Provider']) +
        num(r['Shipping Rebate From Shopee']) +
        // A charge, but Sku rows print it as a positive number.
        -Math.abs(num(r['Reverse Shipping Fee'])) +
        num(r['Shipping Fee Saver Program Savings']) +
        num(r['Return to Seller Fee']),
    );
    const vouchersAndRebates =
      num(r['Rebate Provided by Shopee']) +
      num(r['Voucher Sponsored by Seller']) +
      num(r['Coin Cashback Sponsored by Seller']);
    const lostRaw = r['Lost Compensation'];
    const lostCompensation = lostRaw === '-' ? 0 : num(lostRaw);
    // Shopee changed the per-row Service Fee column header between exports:
    // Nov 2025+ files use the raw i18n key, Jul-Sep 2025 files use the human
    // label. Only one is present per file — coalesce so both parse correctly.
    const serviceFeeRaw =
      r['Service Fee (incl. GST)'] ?? r['ps_finance_pdf_income_service_fee_for_SG'];
    return {
      orderId: r.orderId,
      productName: r.productName,
      productPrice: num(r['Product Price']),
      // Absent from exports that predate the scheme; num() reads that as 0.
      bcrsDeposit: num(r['Beverage Container Return Scheme (BCRS) Deposit']),
      refundAmount: num(r['Refund Amount']),
      totalReleased: num(r['Total Released Amount (S$)']),
      totalShippingFee,
      commissionFee: num(r['Commission fee (Incl. GST)']),
      transactionFee: num(r['Transaction Fee (Incl. Gst)']),
      vouchersAndRebates,
      lostCompensation,
      serviceFee: num(serviceFeeRaw),
      orderedAt: r['Order Creation Date'],
    };
  });
}
