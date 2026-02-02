/**
 * Local-date helpers so "last 7 days" is consistent across human/vehicle counting.
 * Uses local time (not UTC) so charts show the same date range in the user's timezone.
 */

/** Format a Date as YYYY-MM-DD in local time */
export function formatLocalDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Return { startDateStr, endDateStr } for last 7 days (including today) in local time */
export function getLast7DaysRange(): { startDateStr: string; endDateStr: string; startDate: Date; endDate: Date } {
  const endDate = new Date();
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - 6);
  return {
    startDateStr: formatLocalDate(startDate),
    endDateStr: formatLocalDate(endDate),
    startDate,
    endDate,
  };
}

/** Return array of 7 date strings (YYYY-MM-DD) from start to end. Uses same start/end as getLast7DaysRange. */
export function getLast7DaysDateStrings(): string[] {
  const { startDate, endDate } = getLast7DaysRange();
  return getDateStringsBetween(startDate, endDate);
}

/** Build YYYY-MM-DD strings for each day from start to end (inclusive). Exactly 7 days when end = start+6. */
export function getDateStringsBetween(startDate: Date, endDate: Date): string[] {
  const out: string[] = [];
  const d = new Date(startDate.getTime());
  d.setHours(0, 0, 0, 0);
  const end = new Date(endDate.getTime());
  end.setHours(23, 59, 59, 999);
  while (d <= end) {
    out.push(formatLocalDate(d));
    d.setDate(d.getDate() + 1);
  }
  return out;
}

/**
 * Normalize any DB date value to YYYY-MM-DD so it matches our chart date keys (which use local time).
 * Use local time so "28 Jan" in DB matches "2025-01-28" in our 7-day range (same timezone as server).
 */
export function normalizeDateFromDb(value: unknown): string {
  if (value instanceof Date) {
    return formatLocalDate(value);
  }
  const s = String(value ?? '').trim();
  if (!s) return '';
  const match = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) return match[0];
  const d = new Date(s);
  if (!isNaN(d.getTime())) return formatLocalDate(d);
  return '';
}
