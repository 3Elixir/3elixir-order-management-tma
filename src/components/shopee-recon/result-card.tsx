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
  gapFlagged: boolean;
  needsReview: boolean;
};

// The answer first: what Shopee paid and whether it can be trusted. Our own total only
// appears when it disagrees, since otherwise it repeats the same number.
export function ResultCard({ summary, payoutMonths, gapFlagged, needsReview }: Props) {
  const difference = summary.attributedReleased - summary.actualReleased;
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
      {gapFlagged && (
        <p className="mt-2 border-t pt-2 text-sm text-muted-foreground">
          Our total is {fmtSGD(summary.attributedReleased)}, a difference of{' '}
          <span className="font-medium text-foreground">{fmtSGD(difference)}</span>. A few dollars is
          usually rounding in Shopee&apos;s file. Check anything bigger.
        </p>
      )}
    </Card>
  );
}
