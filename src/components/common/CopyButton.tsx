import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { toast } from 'sonner';
import { cn, shortId } from '@/lib/utils';

export function CopyButton({ value, label = 'Copy', className }: { value: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex size-8 shrink-0 items-center justify-center rounded-[10px] text-soft hover:bg-cream/[.06] hover:text-cream',
        className,
      )}
      onClick={async (e) => {
        e.stopPropagation();
        try {
          await navigator.clipboard.writeText(value);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } catch {
          toast.error('Could not copy. Select and copy it by hand.');
        }
      }}
    >
      {done ? <Check className="size-4 text-lagoon" /> : <Copy className="size-4" />}
    </button>
  );
}

/** Shortened UUID with a copy button. */
export function IdChip({ id, full, className }: { id: string; full?: boolean; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-0.5 font-mono text-xs text-soft', className)}>
      <span title={id}>{full ? id : shortId(id)}</span>
      <CopyButton value={id} label="Copy ID" />
    </span>
  );
}
