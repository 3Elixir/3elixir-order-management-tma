import { Tabs, TabsContent, TabsList, TabsTrigger } from '~/components/ui/tabs';
import { DataTable } from './data-table';
import type { CompiledRow, SummaryRow, ProductBreakdownRow } from '~/lib/recon/schema';
import { fmtSGD } from './result-card';

type Props = {
  compiled: CompiledRow[];
  breakdown: ProductBreakdownRow[];
  summary: SummaryRow;
};

const fmt2 = (v: unknown) => (typeof v === 'number' ? v.toFixed(2) : String(v ?? ''));
const sumOf = (rows: ProductBreakdownRow[], key: 'totalQuantity' | 'netRevenue' | 'totalFees') =>
  rows.reduce((sum, r) => sum + r[key], 0);

const FEE_LINES: { key: keyof SummaryRow; label: string }[] = [
  { key: 'commissionFee', label: 'Commission' },
  { key: 'transactionFee', label: 'Transaction' },
  { key: 'totalShippingFee', label: 'Shipping' },
  { key: 'serviceFee', label: 'Service' },
];
const OTHER_LINES: { key: keyof SummaryRow; label: string }[] = [
  { key: 'vouchersAndRebates', label: 'Vouchers & rebates' },
  { key: 'totalReleased', label: 'Released before adjustments' },
  { key: 'adjustments', label: 'Adjustments' },
];

function Line({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <div
      className={`flex items-baseline justify-between gap-3 px-4 py-2.5 text-sm ${strong ? 'font-semibold' : ''}`}
    >
      <span className={strong ? '' : 'text-muted-foreground'}>{label}</span>
      <span className="tabular-nums">{fmtSGD(value)}</span>
    </div>
  );
}

const TAB = 'min-h-10 flex-1 sm:flex-none';

export function ResultTabs({ compiled, breakdown, summary }: Props) {
  return (
    <Tabs defaultValue="products" className="mt-4 sm:mt-6">
      <TabsList className="flex h-auto w-full sm:inline-flex sm:w-auto">
        <TabsTrigger value="products" className={TAB}>Products</TabsTrigger>
        <TabsTrigger value="fees" className={TAB}>Fees</TabsTrigger>
        {/* Over a thousand lines and five columns: on a phone it's only in the Excel file. */}
        <TabsTrigger value="lines" className={`${TAB} hidden md:inline-flex`}>All lines</TabsTrigger>
      </TabsList>

      <TabsContent value="products">
        <p className="mb-2 flex items-baseline justify-between gap-3 px-1 text-sm">
          <span className="text-muted-foreground">Total order amount, before refunds</span>
          <span className="font-semibold tabular-nums">{fmtSGD(summary.totalOrderAmount)}</span>
        </p>
        <ul className="divide-y rounded-xl border bg-card md:hidden">
          {breakdown.map((r) => (
            <li key={r.sku} className="flex items-start justify-between gap-3 px-4 py-2.5">
              <div className="min-w-0">
                <p className="break-words text-sm font-medium">{r.sku || '(No SKU)'}</p>
                <p className="text-xs text-muted-foreground">
                  {r.sku === '(Unmatched)'
                    ? 'No matching order'
                    : `${r.totalQuantity} sold${r.totalQuantity > 0 ? ` at ${fmtSGD(r.revenuePerUnit)}` : ''}`}
                </p>
              </div>
              <div className="shrink-0 text-right tabular-nums">
                <p className="text-sm font-medium">{fmtSGD(r.totalOrderAmount)}</p>
                <p className="text-xs text-muted-foreground">{fmtSGD(r.netRevenue)} after fees</p>
              </div>
            </li>
          ))}
        </ul>
        <div className="hidden md:block">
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
              totalQuantity: String(sumOf(breakdown, 'totalQuantity')),
              netRevenue: fmt2(sumOf(breakdown, 'netRevenue')),
              totalFees: fmt2(sumOf(breakdown, 'totalFees')),
              totalOrderAmount: fmt2(summary.totalOrderAmount),
            }}
          />
        </div>
      </TabsContent>

      <TabsContent value="fees" className="md:max-w-md">
        <div className="divide-y rounded-xl border bg-card">
          {FEE_LINES.map((l) => <Line key={l.key} label={l.label} value={summary[l.key]} />)}
          <Line label="Total fees" value={summary.totalExpenses} strong />
        </div>
        <div className="mt-3 divide-y rounded-xl border bg-card">
          {OTHER_LINES.map((l) => <Line key={l.key} label={l.label} value={summary[l.key]} />)}
        </div>
      </TabsContent>

      <TabsContent value="lines" className="hidden md:block md:data-[state=inactive]:hidden">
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
    </Tabs>
  );
}
