import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '~/components/ui/alert';
import { monthList } from '~/lib/recon/periods';
import type { UnmatchedRow } from '~/lib/recon/schema';
import { fmtSGD } from './result-card';

type Props = {
  count: number;
  rows: UnmatchedRow[];
  missingOrderMonths: string[];
  problems: string[];
};

export function UnmatchedBanner({ count, rows, missingOrderMonths, problems }: Props) {
  const [open, setOpen] = useState(false);
  const wrongMonth = missingOrderMonths.length > 0;
  if (count === 0 && problems.length === 0) return null;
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
              : "This doesn't add up"}
          </AlertTitle>
          <AlertDescription className="space-y-1">
            {wrongMonth && (
              <p>
                Orders from <strong>{monthList(missingOrderMonths)}</strong> are missing. Add{' '}
                {missingOrderMonths.length === 1 ? 'that file' : 'those files'} and run it again.
              </p>
            )}
            {count > 0 && <p>Shopee paid {fmtSGD(total)} for them. Their sales are under Unmatched below.</p>}
            {problems.map((p) => <p key={p}>{p}</p>)}
          </AlertDescription>

          {rows.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                className="inline-flex min-h-11 items-center gap-1 text-sm font-medium underline underline-offset-2"
                aria-expanded={open}
              >
                {open ? 'Hide' : 'Show'} these payouts
                <ChevronDown
                  className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`}
                />
              </button>

              {open && (
                <ul className="max-h-80 divide-y overflow-y-auto divide-yellow-200 rounded-md border border-yellow-300 bg-white/60 text-xs">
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
