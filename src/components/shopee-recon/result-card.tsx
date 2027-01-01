import type { SummaryRow } from '~/lib/recon/schema';
import { monthList } from '~/lib/recon/periods';
import { Card } from '~/components/ui/card';

export const fmtSGD = (n: number) =>
  new Intl.NumberFormat('en-SG', {
    style: 'currency',
    currency: 'SGD',
    minimumFractionDigits: 2,
  }).format(n);

type Props = {
  summary: SummaryRow;
  payoutMonths: string[];
  needsReview: boolean;
};

// The answer first: what Shopee paid and whether it can be trusted. Reasons for doubt are in
// the banner below.
export function ResultCard({ summary, payoutMonths, needsReview }: Props) {
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Shopee paid{payoutMonths.length > 0 && `, ${monthList(payoutMonths)}`}
        </p>
        <span
          className={`shrink-0 rounded px-2 py-0.5 text-xs font-medium ${
            needsReview
              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
              : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
          }`}
        >
          {needsReview ? 'Needs checking' : 'Matches Shopee ✓'}
        </span>
      </div>
      <p className="mt-1 text-3xl font-semibold tabular-nums tracking-tight">
        {fmtSGD(summary.actualReleased)}
      </p>
    </Card>
  );
}
