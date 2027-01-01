import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '~/components/ui/alert';
import { monthList } from '~/lib/recon/periods';
import type { UnmatchedRow } from '~/lib/recon/schema';
import { fmtSGD } from './summary-cards';

type Props = {
  count: number;
  rows: UnmatchedRow[];
  payoutMonths: string[];
  missingOrderMonths: string[];
};

export function UnmatchedBanner({ count, rows, payoutMonths, missingOrderMonths }: Props) {
  const [open, setOpen] = useState(false);
  const wrongMonth = missingOrderMonths.length > 0;
  if (count === 0 && !wrongMonth) return null;
  const total = rows.reduce((sum, r) => sum + r.totalReleased, 0);

  return (
    <Alert className="mt-4 border-yellow-300 bg-yellow-50 text-yellow-900">
      <div className="flex items-start gap-3">
        <svg
          xmlns="http://www.w3.org/2000/svg"
          className="mt-0.5 h-6 w-6 shrink-0"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
          <line x1="12" y1="9" x2="12" y2="13" />
          <line x1="12" y1="17" x2="12.01" y2="17" />
        </svg>
        <div className="min-w-0 flex-1">
          <AlertTitle className="text-base font-medium leading-snug">
            {count > 0
              ? `${count} payout${count === 1 ? ' has' : 's have'} no matching order`
              : 'Check your order files'}
          </AlertTitle>
          <AlertDescription className="space-y-2">
            {wrongMonth && (
              <p>
                The income file is for {monthList(payoutMonths)}, but there are no orders from{' '}
                <strong>{monthList(missingOrderMonths)}</strong>. Upload the missing orders and run
                it again.
              </p>
            )}
            {count > 0 && (
              <p>
                Shopee paid {fmtSGD(total)} for orders that aren&apos;t in your order files. It&apos;s
                in the totals, but we can&apos;t tell which SKU it belongs to.
              </p>
            )}
          </AlertDescription>

          {rows.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                className="mt-2 inline-flex items-center gap-1 text-sm font-medium underline underline-offset-2"
                aria-expanded={open}
              >
                {open ? 'Hide' : 'Show'} these payouts
                <ChevronDown
                  className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`}
                />
              </button>

              {open && (
                <ul className="mt-2 divide-y divide-yellow-200 rounded-md border border-yellow-300 bg-white/60 text-xs">
                  {rows.map((r, i) => (
                    <li key={`${r.orderId}-${i}`} className="flex items-start justify-between gap-3 px-2 py-1.5">
                      <div className="min-w-0">
                        <p className="break-words">{r.productName || '—'}</p>
                        <p className="font-mono text-yellow-800">{r.orderId || '—'}</p>
                      </div>
                      <span className="shrink-0 tabular-nums">{fmtSGD(r.totalReleased)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      </div>
    </Alert>
  );
}
