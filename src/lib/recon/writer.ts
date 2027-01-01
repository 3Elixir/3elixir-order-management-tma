import ExcelJS from 'exceljs';
import type { CompiledRow, SummaryRow, ProductBreakdownRow, UnmatchedRow } from './schema';

type SheetSpec = {
  name: string;
  headers: string[];
  rows: (string | number | null)[][];
  totalRow?: (string | number | null)[];
};

function addSheet(wb: ExcelJS.Workbook, spec: SheetSpec): void {
  const ws = wb.addWorksheet(spec.name);
  ws.addRow(spec.headers);
  for (const r of spec.rows) ws.addRow(r);
  if (spec.totalRow) ws.addRow(spec.totalRow).font = { bold: true };
  ws.getRow(1).font = { bold: true };
  // Compute column widths: max(header, max cell length) + 2
  ws.columns = spec.headers.map((h, i) => {
    let max = h.length;
    for (const r of spec.rows) {
      const v = r[i];
      const len = v == null ? 0 : String(v).length;
      if (len > max) max = len;
    }
    return { header: h, width: max + 2 };
  });
  // Format numeric cells to 2 decimal places
  ws.eachRow({ includeEmpty: false }, (row, rowNum) => {
    if (rowNum === 1) return;
    row.eachCell((cell) => {
      if (typeof cell.value === 'number') cell.numFmt = '0.00';
    });
  });
}

export async function writeWorkbook(input: {
  compiled: CompiledRow[];
  breakdown: ProductBreakdownRow[];
  summary: SummaryRow;
  unmatched?: UnmatchedRow[];
}): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  addSheet(wb, {
    name: 'Income Compiled',
    // Rows include fees and refunds, so this is not the order amount.
    headers: ['SKU Reference No.', 'Order ID', 'Product Name', 'Quantity', 'Amount (S$)'],
    rows: input.compiled.map((r) => [r.sku, r.orderId, r.productName, r.quantity, r.totalOrderAmount]),
  });
  addSheet(wb, {
    name: 'Product Breakdown',
    headers: [
      'SKU Reference No.',
      'Total Quantity',
      'Revenue per Unit',
      'Net Revenue',
      'Total Fees',
      'Total Order Amount',
    ],
    rows: input.breakdown.map((r) => [
      r.sku,
      r.totalQuantity,
      r.revenuePerUnit,
      r.netRevenue,
      r.totalFees,
      r.totalOrderAmount,
    ]),
    totalRow: [
      'Total',
      input.breakdown.reduce((s, r) => s + r.totalQuantity, 0),
      null,
      input.breakdown.reduce((s, r) => s + r.netRevenue, 0),
      input.breakdown.reduce((s, r) => s + r.totalFees, 0),
      input.breakdown.reduce((s, r) => s + r.totalOrderAmount, 0),
    ],
  });
  addSheet(wb, {
    name: 'Income Summary',
    headers: [
      'Total Order Amount',
      'Released Before Adjustments (S$)',
      'Commission fee (Incl. GST)',
      'Transaction Fee (Incl. Gst)',
      'Total Shipping Fee',
      'Vouchers & Rebates',
      'Service Fee',
      'Adjustments',
      'Actual Released Amount',
      'Total Expenses',
      'Difference',
    ],
    rows: [[
      input.summary.totalOrderAmount,
      input.summary.totalReleased,
      input.summary.commissionFee,
      input.summary.transactionFee,
      input.summary.totalShippingFee,
      input.summary.vouchersAndRebates,
      input.summary.serviceFee,
      input.summary.adjustments,
      input.summary.actualReleased,
      input.summary.totalExpenses,
      // Sum of Income Compiled − what Shopee released
      input.summary.attributedReleased - input.summary.actualReleased,
    ]],
  });
  // Unmatched income rows — income lines that matched no order on (Order ID,
  // Product Name). Their dollars are still folded into the other sheets; this
  // sheet lists them explicitly so they can be chased. Empty = none unmatched.
  addSheet(wb, {
    name: 'Unmatched',
    headers: ['Order ID', 'Product Name', 'Total Released Amount (S$)'],
    rows: (input.unmatched ?? []).map((r) => [r.orderId, r.productName, r.totalReleased]),
  });
  const arr = await wb.xlsx.writeBuffer();
  return Buffer.from(arr);
}
