import { formatIST, formatRelative, formatUTC } from '@/lib/format';

/** Relative time with the exact IST time (and UTC) on hover. */
export function RelativeTime({ value }: { value: string | null | undefined }) {
  if (!value) return <span className="text-mute">—</span>;
  return (
    <time dateTime={value} title={`${formatIST(value)}\n${formatUTC(value)}`} className="whitespace-nowrap">
      {formatRelative(value)}
    </time>
  );
}

/** Exact IST time with UTC on hover. */
export function ExactTime({ value }: { value: string | null | undefined }) {
  if (!value) return <span className="text-mute">—</span>;
  return (
    <time dateTime={value} title={formatUTC(value)} className="whitespace-nowrap tabular">
      {formatIST(value)}
    </time>
  );
}
