// Months are 'YYYY-MM' strings.

export function monthOf(v: unknown): string | null {
  const s = v instanceof Date && !Number.isNaN(v.getTime()) ? v.toISOString() : String(v ?? '');
  return /^(\d{4}-\d{2})-\d{2}/.exec(s)?.[1] ?? null;
}

export function distinctMonths(values: unknown[]): string[] {
  const months = values.map(monthOf).filter((m): m is string => m != null);
  return [...new Set(months)].sort();
}

// Months that unmatched payouts were ordered in but no order file covers. Going by what's
// actually unmatched means a shop with no orders last month isn't asked for an empty file.
export function missingOrderMonths(unmatchedMonths: string[], orderMonths: string[]): string[] {
  if (orderMonths.length === 0) return [];
  return unmatchedMonths.filter((m) => !orderMonths.includes(m));
}

export function monthLabel(month: string): string {
  return new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${month}-01T00:00:00Z`));
}

export const monthList = (months: string[]) => months.map(monthLabel).join(' and ');
