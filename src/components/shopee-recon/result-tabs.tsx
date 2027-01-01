import { Tabs, TabsContent, TabsList, TabsTrigger } from '~/components/ui/tabs';
import { DataTable } from './data-table';
import type { CompiledRow, SummaryRow, ProductBreakdownRow } from '~/lib/recon/schema';
import { fmtSGD } from './summary-cards';

type Props = {
  compiled: CompiledRow[];
  breakdown: ProductBreakdownRow[];
  summary: SummaryRow;
};

const fmt2 = (v: unknown) => (typeof v === 'number' ? v.toFixed(2) : String(v ?? ''));

// Listed downwards so every figure fits on a phone.
const SUMMARY_LINES: { key: keyof SummaryRow; label: string }[] = [
  { key: 'totalOrderAmount', label: 'Total Order Amount (before refunds)' },
  { key: 'commissionFee', label: 'Commission Fee (incl. GST)' },
  { key: 'transactionFee', label: 'Transaction Fee (incl. GST)' },
  { key: 'totalShippingFee', label: 'Shipping Fee' },
  { key: 'serviceFee', label: 'Service Fee (incl. GST)' },
  { key: 'totalExpenses', label: 'Total Expenses (the fees above)' },
  { key: 'vouchersAndRebates', label: 'Vouchers & Rebates' },
  { key: 'totalReleased', label: 'Released before adjustments' },
  { key: 'adjustments', label: 'Adjustments' },
];

export function ResultTabs({ compiled, breakdown, summary }: Props) {
  return (
    <Tabs defaultValue="compiled" className="mt-4 sm:mt-6">
      <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
        <TabsList className="w-max min-w-full sm:w-auto">
          <TabsTrigger value="compiled">Income Compiled</TabsTrigger>
          <TabsTrigger value="breakdown">Product Breakdown</TabsTrigger>
          <TabsTrigger value="summary">Income Summary</TabsTrigger>
        </TabsList>
      </div>
      <TabsContent value="compiled">
        <DataTable
          rows={compiled}
          columns={[
            { key: 'sku', header: 'SKU Reference No.' },
            { key: 'orderId', header: 'Order ID' },
            { key: 'productName', header: 'Product Name' },
            { key: 'quantity', header: 'Quantity', align: 'right' },
            { key: 'totalOrderAmount', header: 'Amount', format: fmt2, align: 'right' },
          ]}
          footer={{
            productName: 'Total released',
            totalOrderAmount: fmtSGD(summary.attributedReleased),
          }}
        />
      </TabsContent>
      <TabsContent value="breakdown">
        <p className="mb-2 flex items-baseline justify-between gap-3 text-sm">
          <span className="text-muted-foreground">Total Order Amount (before refunds)</span>
          <span className="font-semibold tabular-nums">{fmtSGD(summary.totalOrderAmount)}</span>
        </p>
        <DataTable
          rows={breakdown}
          columns={[
            { key: 'sku', header: 'SKU Reference No.' },
            { key: 'totalQuantity', header: 'Total Quantity', align: 'right' },
            { key: 'revenuePerUnit', header: 'Revenue per Unit', format: fmt2, align: 'right' },
            { key: 'netRevenue', header: 'Net Revenue', format: fmt2, align: 'right' },
            { key: 'totalFees', header: 'Total Fees', format: fmt2, align: 'right' },
            { key: 'totalOrderAmount', header: 'Total Order Amount', format: fmt2, align: 'right' },
          ]}
          footer={{
            sku: 'Total',
            totalQuantity: String(breakdown.reduce((sum, r) => sum + r.totalQuantity, 0)),
            netRevenue: fmt2(breakdown.reduce((sum, r) => sum + r.netRevenue, 0)),
            totalFees: fmt2(breakdown.reduce((sum, r) => sum + r.totalFees, 0)),
            totalOrderAmount: fmt2(summary.totalOrderAmount),
          }}
        />
      </TabsContent>
      <TabsContent value="summary">
        <DataTable
          rows={SUMMARY_LINES.map(({ key, label }) => ({ label, amount: summary[key] }))}
          columns={[
            { key: 'label', header: 'Item' },
            { key: 'amount', header: 'Amount', format: (v) => fmtSGD(v as number), align: 'right' },
          ]}
          footer={{ label: 'Shopee paid', amount: fmtSGD(summary.actualReleased) }}
        />
      </TabsContent>
    </Tabs>
  );
}
