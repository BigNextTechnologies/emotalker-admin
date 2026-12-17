import { cn } from '@/lib/utils';
import { formatNumber, formatRupees } from '@/lib/format';

/** Coins: marigold dot + number + the word "coins". Never mixed with rupees in one column. */
export function Coins({ value, className, signed }: { value: number | null | undefined; className?: string; signed?: boolean }) {
  const sign = signed && value !== null && value !== undefined && value > 0 ? '+' : '';
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap tabular', className)}>
      <span aria-hidden className="inline-block size-2.5 rounded-full bg-marigold shadow-[0_0_0_2px_rgba(255,176,32,.2)]" />
      <span className="font-bold">
        {sign}
        {formatNumber(value)}
      </span>
      <span className="text-soft">coins</span>
    </span>
  );
}

export function Rupees({ value, className }: { value: number | string | null | undefined; className?: string }) {
  return <span className={cn('whitespace-nowrap font-bold tabular', className)}>{formatRupees(value)}</span>;
}
