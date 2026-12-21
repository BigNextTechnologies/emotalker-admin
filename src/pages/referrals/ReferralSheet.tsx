import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { CheckCircle2, XCircle } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import { approveReferral, getReferral, rejectReferral, type ReferralDetail, type ReferralStatus } from '@/api/referrals';
import { Can } from '@/auth/Can';
import { Button } from '@/components/ui/button';
import { Dialog, SheetContent } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { IdChip } from '@/components/common/CopyButton';
import { ExactTime } from '@/components/common/DateTime';
import { Field } from '@/components/common/Field';
import { Pill, type Tone } from '@/components/common/Pill';
import { ErrorState } from '@/components/common/States';
import { applyServerErrors, toastError } from '@/lib/forms';
import { formatNumber, humanize } from '@/lib/format';

const STATUS: Record<ReferralStatus, { tone: Tone; label: string }> = {
  pending: { tone: 'mute', label: 'Pending' },
  registered: { tone: 'lilac', label: 'Signed up' },
  qualified: { tone: 'marigold', label: 'Held for review' },
  rewarded: { tone: 'lagoon', label: 'Rewarded' },
  rejected: { tone: 'rose', label: 'Rejected' },
  expired: { tone: 'mute', label: 'Expired' },
};

export function referralStatusLabel(status: ReferralStatus): string {
  return STATUS[status]?.label ?? humanize(status);
}

export function ReferralStatusPill({ status }: { status: ReferralStatus }) {
  const s = STATUS[status] ?? { tone: 'mute' as Tone, label: status };
  return <Pill tone={s.tone}>{s.label}</Pill>;
}

export const FLAG_LABELS: Record<string, string> = {
  ip_velocity: 'Many signups from one network',
  referrer_velocity: 'Many referrals from this referrer today',
};

export const SOURCE_LABELS: Record<string, string> = {
  install_referrer: 'Play install link',
  link: 'Link',
  manual: 'Code typed in app',
  signup: 'Code at sign-in',
};

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-line/50 py-2 last:border-0">
      <dt className="text-sm text-soft">{label}</dt>
      <dd className="min-w-0 break-words text-right text-sm">{children ?? <span className="text-mute">—</span>}</dd>
    </div>
  );
}

function Party({ title, party }: { title: string; party: ReferralDetail['referrer'] }) {
  return (
    <div className="rounded-control border border-line p-3">
      <p className="text-xs font-bold uppercase tracking-wide text-mute">{title}</p>
      <p className="mt-1 font-bold">{party.name || 'No name'}</p>
      <p className="truncate text-xs text-soft">{party.email}</p>
      <Can permission="users.read">
        <Link to={`/users/${party.user_id}`} className="mt-1 inline-block text-xs font-bold text-rose hover:underline">
          Open user
        </Link>
      </Can>
    </div>
  );
}

const rejectSchema = z.object({
  reason: z.string().trim().min(3, 'At least 3 characters').max(60, 'At most 60 characters'),
});
type RejectValues = z.infer<typeof rejectSchema>;

function RejectDialog({ referral, open, onOpenChange, onDone }: { referral: ReferralDetail; open: boolean; onOpenChange: (o: boolean) => void; onDone: (r: ReferralDetail) => void }) {
  const { register, handleSubmit, formState, setError, reset } = useForm<RejectValues>({ resolver: zodResolver(rejectSchema), defaultValues: { reason: '' } });
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(o) => {
        if (!o) reset();
        onOpenChange(o);
      }}
      title="Reject referral"
      description="Neither user will be rewarded for this referral. Users only see that it was not eligible, never your reason."
      confirmLabel="Reject referral"
      danger
      onConfirm={() =>
        new Promise<void>((resolve, reject) => {
          void handleSubmit(
            async (v) => {
              try {
                const updated = await rejectReferral(referral.id, v.reason.trim());
                toast.success('Referral rejected.');
                onDone(updated);
                resolve();
              } catch (e) {
                applyServerErrors(e, setError, ['reason']);
                toastError(e, 'Reject failed');
                reject(e);
              }
            },
            () => reject(new Error('invalid')),
          )();
        })
      }
    >
      <Field label="Internal reason" error={formState.errors.reason?.message} hint="3–60 characters, admins only">
        <Input {...register('reason')} maxLength={60} placeholder="e.g. duplicate_device" />
      </Field>
    </ConfirmDialog>
  );
}

export function ReferralSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const qc = useQueryClient();
  const [dialog, setDialog] = useState<'approve' | 'reject' | null>(null);
  const q = useQuery({ queryKey: ['referrals', 'detail', id], queryFn: ({ signal }) => getReferral(id, signal) });
  const r = q.data;

  const done = (updated: ReferralDetail) => {
    qc.setQueryData(['referrals', 'detail', id], updated);
    void qc.invalidateQueries({ queryKey: ['referrals', 'list'] });
    void qc.invalidateQueries({ queryKey: ['referrals', 'stats'] });
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <SheetContent aria-describedby={undefined} className="sm:max-w-2xl">
        <div className="border-b border-line p-6 pr-14">
          <DialogPrimitive.Title className="font-display text-xl font-bold">Referral</DialogPrimitive.Title>
          {r && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <ReferralStatusPill status={r.status} />
              <span className="font-mono text-sm">{r.referral_code}</span>
              <IdChip id={r.id} />
            </div>
          )}
        </div>
        <div className="space-y-5 p-6">
          {q.isLoading && <Skeleton className="h-64 rounded-card" />}
          {q.error && <ErrorState error={q.error} onRetry={() => q.refetch()} />}
          {r && (
            <>
              {r.flagged && (
                <div role="note" className="rounded-control border border-marigold/40 bg-marigold/[.12] px-3 py-2 text-sm text-[#FFD98A]">
                  <p className="font-bold">Fraud signals</p>
                  <ul className="mt-1 list-disc pl-5">
                    {r.flag_reasons.map((f) => (
                      <li key={f}>{FLAG_LABELS[f] ?? humanize(f)}</li>
                    ))}
                  </ul>
                  {r.status === 'qualified' && <p className="mt-1">The friend qualified. Rewards wait for your decision.</p>}
                </div>
              )}
              {(r.status === 'qualified' || r.status === 'registered' || r.status === 'pending') && (
                <Can permission="referrals.manage">
                  <div className="flex flex-wrap gap-2">
                    {r.status === 'qualified' && (
                      <Button variant="primary" onClick={() => setDialog('approve')}>
                        <CheckCircle2 aria-hidden /> Approve and reward
                      </Button>
                    )}
                    <Button variant="danger" onClick={() => setDialog('reject')}>
                      <XCircle aria-hidden /> Reject
                    </Button>
                  </div>
                </Can>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                <Party title="Referrer" party={r.referrer} />
                <Party title="Invited friend" party={r.referred} />
              </div>
              <dl>
                <Row label="Source">{r.attribution_source ? SOURCE_LABELS[r.attribution_source] ?? humanize(r.attribution_source) : null}</Row>
                <Row label="Campaign">{r.attribution_campaign}</Row>
                <Row label="Signed up"><ExactTime value={r.created_at} /></Row>
                <Row label="Qualified">{r.qualified_at && <ExactTime value={r.qualified_at} />}</Row>
                <Row label="Rewarded">{r.rewarded_at && <ExactTime value={r.rewarded_at} />}</Row>
                <Row label="Rejected">{r.rejected_at && <><ExactTime value={r.rejected_at} /> · {r.rejection_reason}</>}</Row>
                <Row label="Expired">{r.expired_at && <ExactTime value={r.expired_at} />}</Row>
                <Row label="Reviewed">{r.reviewed_at && <ExactTime value={r.reviewed_at} />}</Row>
              </dl>
              <section aria-label="Rewards">
                <h3 className="mb-2 font-bold">Rewards</h3>
                {r.rewards.length === 0 ? (
                  <p className="text-sm text-soft">No coins credited.</p>
                ) : (
                  <ul className="space-y-1 text-sm">
                    {r.rewards.map((w) => (
                      <li key={`${w.reward_type}-${w.user_id}`} className="flex justify-between gap-3">
                        <span>{w.reward_type === 'referrer' ? 'Referrer' : 'Friend'}: {formatNumber(w.coins)} coins</span>
                        <span className="font-mono text-xs text-soft">{w.wallet_transaction_id}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <section aria-label="Timeline">
                <h3 className="mb-2 font-bold">Timeline</h3>
                <ol className="space-y-1 text-sm">
                  {r.events.map((e, i) => (
                    <li key={i} className="flex justify-between gap-3">
                      <span>{humanize(e.event_type)}{e.channel ? ` (${e.channel})` : ''}</span>
                      <ExactTime value={e.created_at} />
                    </li>
                  ))}
                </ol>
              </section>
              <ConfirmDialog
                open={dialog === 'approve'}
                onOpenChange={(o) => !o && setDialog(null)}
                title="Approve this referral?"
                description={`${r.referrer.name || 'The referrer'} and ${r.referred.name || 'the friend'} each get their referral coins now, at the current reward amounts. This happens once and cannot be undone.`}
                confirmLabel="Approve and reward"
                onConfirm={async () => {
                  try {
                    done(await approveReferral(r.id));
                    toast.success('Referral approved. Both users were rewarded.');
                  } catch (e) {
                    toastError(e, 'Approve failed');
                    void q.refetch();
                    throw e;
                  }
                }}
              />
              <RejectDialog referral={r} open={dialog === 'reject'} onOpenChange={(o) => !o && setDialog(null)} onDone={done} />
            </>
          )}
        </div>
      </SheetContent>
    </Dialog>
  );
}
