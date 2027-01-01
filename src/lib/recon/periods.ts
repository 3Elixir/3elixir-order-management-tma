// Months are 'YYYY-MM' strings.

export function monthOf(v: unknown): string | null {
  const s = v instanceof Date && !Number.isNaN(v.getTime()) ? v.toISOString() : String(v ?? '');
  return /^(\d{4}-\d{2})-\d{2}/.exec(s)?.[1] ?? null;
}

export function distinctMonths(values: unknown[]): string[] {
  const months = values.map(monthOf).filter((m): m is string => m != null);
  return [...new Set(months)].sort();
}

function previousMonth(month: string): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
}

// Payouts in a month come from orders placed that month or the one before. Returns the
// months the order files should have covered but don't. Empty when a file has no dates.
export function missingOrderMonths(payoutMonths: string[], orderMonths: string[]): string[] {
  const first = [...payoutMonths].sort()[0];
  if (!first || orderMonths.length === 0) return [];
  const covered = new Set(orderMonths);
  return [...new Set([previousMonth(first), ...payoutMonths])].sort().filter((m) => !covered.has(m));
}

export function monthLabel(month: string): string {
  return new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${month}-01T00:00:00Z`));
}

export const monthList = (months: string[]) => months.map(monthLabel).join(' and ');
