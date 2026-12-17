import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { generateUserOffer, previewUserOffers } from '@/api/offers';
import { Can } from '@/auth/Can';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/common/States';
import { Pill } from '@/components/common/Pill';
import { humanize } from '@/lib/format';
import { toastError } from '@/lib/forms';

function renderValue(v: unknown): string {
  if (v === null || v === undefined) return '—';
  if (typeof v === 'number') return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(v);
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (typeof v === 'string') return v;
  return JSON.stringify(v);
}

/** Offer engine view of one user: profile signals and the rules that match now. */
export function UserOffersCard({ userId, deleted }: { userId: string; deleted: boolean }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['offers', 'preview', userId],
    queryFn: ({ signal }) => previewUserOffers(userId, signal),
    enabled: !deleted,
  });
  const gen = useMutation({
    mutationFn: () => generateUserOffer(userId),
    onSuccess: (r) => {
      if (r.generated) toast.success(`Offer generated: ${r.offer?.offer_title ?? 'new offer'}.`);
      else toast.info(`No offer generated: ${humanize(r.skipped_reason) || 'no rule matched'}.`);
      void qc.invalidateQueries({ queryKey: ['offers'] });
    },
    onError: (e) => toastError(e, 'Generate failed'),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Offers</CardTitle>
        <Can permission="offers.manage">
          <Button size="sm" onClick={() => gen.mutate()} loading={gen.isPending} disabled={deleted}>
            <Sparkles /> Generate now
          </Button>
        </Can>
      </CardHeader>
      <CardContent>
        {deleted ? (
          <p className="text-sm text-soft">Deleted users don't get offers.</p>
        ) : q.isLoading ? (
          <Skeleton className="h-24" />
        ) : q.error ? (
          <ErrorState error={q.error} onRetry={() => q.refetch()} className="py-6" />
        ) : q.data ? (
          <div className="space-y-4">
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-mute">Rules matching now</p>
              {q.data.matching_rules.length === 0 ? (
                <p className="text-sm text-soft">No rule matches this user right now.</p>
              ) : (
                <ul className="flex flex-wrap gap-2">
                  {q.data.matching_rules.map((m) => (
                    <li key={`${m.rule_key}-${m.package_id}`}>
                      <Pill tone="lilac">
                        {humanize(m.rule_key)} · {m.package_name}
                        {m.variant ? ` · ${m.variant}` : ''}
                      </Pill>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <details className="group">
              <summary className="cursor-pointer text-sm font-bold text-soft hover:text-cream">Engine profile</summary>
              <dl className="mt-3 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
                {Object.entries(q.data.profile).map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-4 border-b border-line/50 py-1">
                    <dt className="text-soft">{humanize(k)}</dt>
                    <dd className="truncate text-right tabular" title={renderValue(v)}>
                      {renderValue(v)}
                    </dd>
                  </div>
                ))}
              </dl>
            </details>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
