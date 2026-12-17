import { useId, type ReactElement, cloneElement, type ReactNode } from 'react';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

/** Label + control + hint + error, wired with aria attributes. */
export function Field({
  label,
  error,
  hint,
  children,
  className,
  suffix,
}: {
  /** Rendered inside the control's box on the right, e.g. a show-password button. */
  suffix?: ReactNode;
  label: ReactNode;
  error?: string;
  hint?: ReactNode;
  children: ReactElement<Record<string, unknown>>;
  className?: string;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errId = `${id}-err`;
  const describedBy = [hint ? hintId : null, error ? errId : null].filter(Boolean).join(' ') || undefined;
  return (
    <div className={cn('space-y-1.5', className)}>
      <Label htmlFor={id}>{label}</Label>
      {suffix ? (
        <div className="relative">
          {cloneElement(children, { id, 'aria-invalid': error ? true : undefined, 'aria-describedby': describedBy })}
          <div className="absolute right-1 top-1/2 -translate-y-1/2">{suffix}</div>
        </div>
      ) : (
        cloneElement(children, { id, 'aria-invalid': error ? true : undefined, 'aria-describedby': describedBy })
      )}
      {hint && !error && (
        <p id={hintId} className="text-xs text-mute">
          {hint}
        </p>
      )}
      {error && (
        <p id={errId} role="alert" className="text-xs font-semibold text-[#FFB3C1]">
          {error}
        </p>
      )}
    </div>
  );
}
