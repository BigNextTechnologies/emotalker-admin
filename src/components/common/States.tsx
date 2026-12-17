import type { ReactNode } from 'react';
import { Lock, RotateCw, WifiOff, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { errorMessage, isApiError } from '@/api/errors';
import { cn } from '@/lib/utils';

export function EmptyState({ title = 'Nothing here yet', hint, action, className }: { title?: string; hint?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col items-center justify-center gap-3 px-6 py-14 text-center', className)}>
      <img src="/brand/emotalker-mark.svg" alt="" className="size-12 opacity-80" />
      <p className="font-display text-lg font-bold text-cream">{title}</p>
      {hint && <p className="max-w-sm text-sm text-soft">{hint}</p>}
      {action}
    </div>
  );
}

export function ForbiddenState({ message = "You don't have access to this.", className }: { message?: string; className?: string }) {
  return (
    <div role="status" className={cn('flex flex-col items-center gap-3 px-6 py-14 text-center', className)}>
      <span className="inline-flex size-12 items-center justify-center rounded-full bg-lilac/[.12] text-lilac">
        <Lock className="size-5" aria-hidden />
      </span>
      <p className="font-display text-lg font-bold">{message}</p>
      <p className="max-w-sm text-sm text-soft">Your role doesn't include this. A super admin can change your role.</p>
    </div>
  );
}

export function ErrorState({ error, onRetry, className }: { error: unknown; onRetry?: () => void; className?: string }) {
  if (isApiError(error) && error.status === 403) return <ForbiddenState className={className} />;
  const network = isApiError(error) && error.isNetwork;
  const Icon = network ? WifiOff : TriangleAlert;
  let msg = errorMessage(error);
  if (isApiError(error) && error.status === 429) {
    msg = `Too many requests. Try again in ${error.retryAfterSeconds ?? 60} seconds.`;
  }
  return (
    <div role="alert" className={cn('flex flex-col items-center gap-3 px-6 py-14 text-center', className)}>
      <span className="inline-flex size-12 items-center justify-center rounded-full bg-rose/[.12] text-rose">
        <Icon className="size-5" aria-hidden />
      </span>
      <p className="font-display text-lg font-bold">{network ? 'Connection problem' : "Couldn't load this"}</p>
      <p className="max-w-md text-sm text-soft">{msg}</p>
      {onRetry && (
        <Button variant="ghost" size="sm" onClick={onRetry}>
          <RotateCw /> Retry
        </Button>
      )}
    </div>
  );
}

export function TableSkeleton({ rows = 6, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div className="space-y-3 p-5" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="flex gap-4">
          {Array.from({ length: cols }).map((__, c) => (
            <Skeleton key={c} className="h-5 flex-1" />
          ))}
        </div>
      ))}
    </div>
  );
}

export function PageLoader() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center" aria-busy="true" aria-label="Loading">
      <img src="/brand/emotalker-mark.svg" alt="" className="size-12 animate-pulse" />
    </div>
  );
}
