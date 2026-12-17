import { formatDistanceToNowStrict } from 'date-fns';

export const IST = 'Asia/Kolkata';

const numberFmt = new Intl.NumberFormat('en-IN');
const rupeeFmt = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });
const istFmt = new Intl.DateTimeFormat('en-IN', {
  timeZone: IST,
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
});
const istDateFmt = new Intl.DateTimeFormat('en-IN', { timeZone: IST, day: '2-digit', month: 'short', year: 'numeric' });
const utcFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

export function formatNumber(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—';
  const n = typeof value === 'string' ? Number(value) : value;
  return Number.isFinite(n) ? numberFmt.format(n) : String(value);
}

/** Rupees, with ₹ and en-IN grouping. Accepts the backend's decimal strings. */
export function formatRupees(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—';
  const n = typeof value === 'string' ? Number(value) : value;
  return Number.isFinite(n) ? rupeeFmt.format(n) : String(value);
}

export function formatPercent(ratio: number | null | undefined, digits = 1): string {
  if (ratio === null || ratio === undefined || !Number.isFinite(ratio)) return '—';
  return `${(ratio * 100).toFixed(digits)}%`;
}

function toDate(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Exact time shown in India Standard Time. */
export function formatIST(value: string | Date | null | undefined): string {
  const d = toDate(value);
  return d ? `${istFmt.format(d)} IST` : '—';
}

export function formatISTDate(value: string | Date | null | undefined): string {
  const d = toDate(value);
  return d ? istDateFmt.format(d) : '—';
}

export function formatUTC(value: string | Date | null | undefined): string {
  const d = toDate(value);
  return d ? `${utcFmt.format(d)} UTC` : '—';
}

export function formatRelative(value: string | Date | null | undefined): string {
  const d = toDate(value);
  return d ? formatDistanceToNowStrict(d, { addSuffix: true }) : '—';
}

/** Seconds as m:ss, or h:mm:ss past an hour. */
export function formatDuration(totalSeconds: number | null | undefined): string {
  if (totalSeconds === null || totalSeconds === undefined || totalSeconds < 0) return '—';
  const s = Math.floor(totalSeconds % 60);
  const m = Math.floor((totalSeconds / 60) % 60);
  const h = Math.floor(totalSeconds / 3600);
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

/** Today's date in UTC as YYYY-MM-DD (the backend's signup filters are UTC dates). */
export function utcDateString(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export function daysAgoUTC(days: number, from = new Date()): string {
  const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()));
  d.setUTCDate(d.getUTCDate() - days);
  return utcDateString(d);
}

/** Date in IST as YYYY-MM-DD, used for download filenames. */
export function istDateString(date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: IST }).format(date);
}

export function humanize(value: string | null | undefined): string {
  if (!value) return '—';
  const s = value.replace(/[_.]+/g, ' ').trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** IST calendar-day boundaries as ISO strings with offset (APIs filter on UTC instants). */
export function istDayStart(d: string): string {
  return `${d}T00:00:00+05:30`;
}
export function istDayEnd(d: string): string {
  return `${d}T23:59:59.999+05:30`;
}
