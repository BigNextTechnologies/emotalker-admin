import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import { approveReferral, getReferral, rejectReferral, type Referral, type ReferralDetail, type ReferralStatus } from '@/api/referrals';
import { isApiError } from '@/api/errors';
import { Can } from '@/auth/Can';
import { Button } from '@/components/ui/button';
import { Dialog, SheetContent } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { IdChip } from '@/components/common/CopyButton';
import { ExactTime } from '@/components/common/DateTime';
import { Field } from '@/components/common/Field';
import { Coins } from '@/components/common/Money';
import { Pill, type Tone } from '@/components/common/Pill';
import { ErrorState } from '@/components/common/States';
import { applyServerErrors, toastError } from '@/lib/forms';
import { humanize } from '@/lib/format';

const STATUS: Record<ReferralStatus, { tone: Tone; label: string }> = {
  pending: { tone: 'mute', label: 'Pending' },
  registered: { tone: 'lilac', label: 'Signed up' },
  qualified: { tone: 'marigold', label: 'Qualified' },
  rewarded: { tone: 'lagoon', label: 'Rewarded' },
  rejected: { tone: 'rose', label: 'Rejected' },
  expired: { tone: 'mute', label: 'Expired' },
};

export function referralStatusLabel(status: ReferralStatus): string {
  return STATUS[status]?.label ?? humanize(status);
}

/** A flagged, qualified referral is waiting for an admin; say so instead of "Qualified". */
export function isHeld(r: Pick<Referral, 'status' | 'flagged'>): boolean {
  return r.status === 'qualified' && r.flagged;
}

export function ReferralStatusPill({ referral }: { referral: Pick<Referral, 'status' | 'flagged'> }) {
  if (isHeld(referral)) return <Pill tone="marigold">Held for review</Pill>;
  const s = STATUS[referral.status] ?? { tone: 'mute' as Tone, label: referral.status };
  return <Pill tone={s.tone}>{s.label}</Pill>;
}

const FLAG_REASONS: Record<string, string> = {
  ip_velocity: 'Many signups from one network today',
  referrer_velocity: 'Referrer brought in many people today',
  same_device: 'Same device as the referrer',
  duplicate_device: 'Device already used by another account',
  self_referral: 'Looks like a self-referral',
  network_limit: 'Campaign: many signups from one network today',
  review_threshold: 'Campaign: over its daily review threshold',
  manual_review: 'Campaign holds every referral for review',
  beneficiary_ineligible: 'Campaign reward account is not active',
  beneficiary_too_new: 'Campaign reward account is too new',
};
export function flagReasonLabel(reason: string): string {
  return FLAG_REASONS[reason] ?? humanize(reason);
}

const SOURCES: Record<string, string> = {
  install_referrer: 'Play Store install',
  link: 'Shared link',
  manual: 'Code entered',
  signup: 'At signup',
  legacy_utm: 'Campaign tag (older app or poster)',
};
export function sourceLabel(source: string | null | undefined): string {
  return source ? (SOURCES[source] ?? humanize(source)) : '—';
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-line/50 py-2 last:border-0">
      <dt className="text-sm text-soft">{label}</dt>
      <dd className="min-w-0 break-words text-right text-sm">{children ?? <span className="text-mute">—</span>}</dd>
    </div>
  );
}

function Party({ label, party, onNavigate }: { label: string; party: Referral['referrer']; onNavigate: () => void }) {
  if (!party) return <Row label={label}>Nobody (this campaign rewards only the new user)</Row>;
  return (
    <Row label={label}>
      <span className="block font-bold">{party.name || 'No name'}</span>
      <span className="block text-xs text-soft">{party.email}</span>
      <Can permission="users.read">
        <Link to={`/users/${party.user_id}`} className="text-xs font-bold text-rose hover:underline" onClick={onNavigate}>
          Open user
        </Link>
      </Can>
    </Row>
  );
}

const rejectSchema = z.object({
  reason: z.string().trim().min(3, 'At least 3 characters').max(60, 'At most 60 characters'),
});
type RejectValues = z.infer<typeof rejectSchema>;

function RejectDialog({ referral, open, onOpenChange, onDone }: { referral: ReferralDetail; open: boolean; onOpenChange: (o: boolean) => void; onDone: (r: ReferralDetail) => void }) {
  const { register, handleSubmit, formState, setError, watch, reset } = useForm<RejectValues>({ resolver: zodResolver(rejectSchema), defaultValues: { reason: '' } });
  const len = watch('reason').length;
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(o) => {
        if (!o) reset();
        onOpenChange(o);
      }}
      title="Reject referral"
      description="Nobody gets coins for this referral, now or later. The reason is internal: only admins see it."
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
      <Field label="Reason (admins only)" error={formState.errors.reason?.message} hint={`${len}/60`}>
        <Input {...register('reason')} maxLength={60} placeholder="e.g. duplicate_device" />
      </Field>
    </ConfirmDialog>
  );
}

/** One referral: both people, fraud signals, rewards, events, and the review actions. */
export function ReferralSheet({ referralId, onClose }: { referralId: string; onClose: () => void }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['referrals', 'detail', referralId], queryFn: ({ signal }) => getReferral(referralId, signal) });
  const [dialog, setDialog] = useState<null | 'approve' | 'reject'>(null);
  const r = q.data;

  const done = (updated: ReferralDetail) => {
    qc.setQueryData(['referrals', 'detail', referralId], updated);
    void qc.invalidateQueries({ queryKey: ['referrals'] });
  };

  const canReject = r && (r.status === 'pending' || r.status === 'registered' || r.status === 'qualified');

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <SheetContent aria-describedby={undefined}>
        <div className="border-b border-line p-6 pr-14">
          <DialogPrimitive.Title className="font-display text-xl font-bold">Referral</DialogPrimitive.Title>
          <p className="mt-1 text-sm text-soft">
            <IdChip id={referralId} />
          </p>
        </div>
        <div className="space-y-6 p-6">
          {q.isLoading ? (
            <Skeleton className="h-64" />
          ) : q.error ? (
            <ErrorState error={q.error} onRetry={() => q.refetch()} />
          ) : r ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="font-mono text-2xl font-extrabold">{r.referral_code}</span>
                <ReferralStatusPill referral={r} />
              </div>

              {r.flagged && r.flag_reasons.length > 0 && (
                <div role="note" aria-label="Fraud signals" className="rounded-control border border-marigold/40 bg-marigold/[.08] p-3 text-sm">
                  <p className="flex items-center gap-1.5 font-bold text-marigold">
                    <AlertTriangle className="size-4" aria-hidden /> Fraud signals
                  </p>
                  <ul className="mt-1 list-disc pl-5">
                    {r.flag_reasons.map((f) => (
                      <li key={f}>{flagReasonLabel(f)}</li>
                    ))}
                  </ul>
                </div>
              )}
              {r.rejection_reason && (
                <p role="note" className="rounded-control border border-rose/40 bg-rose/[.08] p-3 text-sm">
                  Rejected: {r.rejection_reason}
                </p>
              )}

              <Can permission="referrals.manage">
                <div className="flex flex-wrap gap-2">
                  {r.status === 'qualified' && (
                    <Button variant="primary" onClick={() => setDialog('approve')}>
                      <CheckCircle2 /> Approve and reward
                    </Button>
                  )}
                  {canReject && (
                    <Button variant="danger" onClick={() => setDialog('reject')}>
                      <XCircle /> Reject
                    </Button>
                  )}
                </div>
              </Can>

              <section>
                <h3 className="mb-1 text-xs font-bold uppercase tracking-wide text-mute">People</h3>
                <dl>
                  <Party label={r.kind === 'campaign' ? 'Reward account' : 'Referrer'} party={r.referrer} onNavigate={onClose} />
                  <Party label={r.kind === 'campaign' ? 'New user' : 'Invited friend'} party={r.referred} onNavigate={onClose} />
                  <Row label="Came from">{sourceLabel(r.attribution_source)}</Row>
                  {r.kind === 'campaign' && r.campaign_id ? (
                    <Row label="Marketing campaign">
                      <Can permission="marketing.read" fallback={<span>{r.campaign_name}</span>}>
                        <Link to={`/campaigns/${r.campaign_id}`} className="font-bold text-rose hover:underline" onClick={onClose}>
                          {r.campaign_name || 'Open campaign'}
                        </Link>
                      </Can>
                    </Row>
                  ) : (
                    <Row label="Campaign tag">{r.attribution_campaign}</Row>
                  )}
                </dl>
              </section>

              {r.kind === 'campaign' && (
                <section>
                  <h3 className="mb-1 text-xs font-bold uppercase tracking-wide text-mute">Fixed at sign-up</h3>
                  <p className="mb-1 text-xs text-soft">This referral pays what the campaign offered when the user joined, even if the campaign changed since.</p>
                  <dl>
                    <Row label="Reward account gets">
                      <Coins value={r.snapshot_referrer_coins ?? 0} />
                    </Row>
                    <Row label="New user gets">
                      <Coins value={r.snapshot_friend_coins ?? 0} />
                    </Row>
                    <Row label="Qualifies on">{r.snapshot_qualification_event ? humanize(r.snapshot_qualification_event) : null}</Row>
                  </dl>
                </section>
              )}

              <section>
                <h3 className="mb-1 text-xs font-bold uppercase tracking-wide text-mute">Rewards</h3>
                {r.rewards.length === 0 ? (
                  <p className="text-sm text-soft">No rewards yet. They're credited when the referral is rewarded.</p>
                ) : (
                  <dl>
                    {r.rewards.map((w) => (
                      <Row
                        key={`${w.reward_type}-${w.user_id}`}
                        label={w.reward_type === 'referrer' ? (r.kind === 'campaign' ? 'To the reward account' : 'To the referrer') : r.kind === 'campaign' ? 'To the new user' : 'To the friend'}
                      >
                        <Coins value={w.coins} /> <span className="text-xs text-soft">· {humanize(w.status)}</span>
                        <span className="block text-xs text-soft">
                          <ExactTime value={w.created_at} />
                        </span>
                      </Row>
                    ))}
                  </dl>
                )}
              </section>

              <section>
                <h3 className="mb-1 text-xs font-bold uppercase tracking-wide text-mute">Timeline</h3>
                <dl>
                  <Row label="Referred">
                    <ExactTime value={r.created_at} />
                  </Row>
                  <Row label="Qualified">{r.qualified_at ? <ExactTime value={r.qualified_at} /> : null}</Row>
                  <Row label="Rewarded">{r.rewarded_at ? <ExactTime value={r.rewarded_at} /> : null}</Row>
                  {r.rejected_at && (
                    <Row label="Rejected">
                      <ExactTime value={r.rejected_at} />
                    </Row>
                  )}
                  {r.expired_at && (
                    <Row label="Expired">
                      <ExactTime value={r.expired_at} />
                    </Row>
                  )}
                  <Row label="Reviewed by">{r.reviewed_by_admin_id ? <IdChip id={r.reviewed_by_admin_id} /> : null}</Row>
                  <Row label="Reviewed">{r.reviewed_at ? <ExactTime value={r.reviewed_at} /> : null}</Row>
                </dl>
              </section>

              {r.events.length > 0 && (
                <section>
                  <h3 className="mb-1 text-xs font-bold uppercase tracking-wide text-mute">Link activity</h3>
                  <dl>
                    {r.events.map((e, i) => (
                      <Row key={`${e.event_type}-${e.created_at}-${i}`} label={`${humanize(e.event_type)}${e.channel ? ` · ${humanize(e.channel)}` : ''}`}>
                        <ExactTime value={e.created_at} />
                      </Row>
                    ))}
                  </dl>
                </section>
              )}

              <ConfirmDialog
                open={dialog === 'approve'}
                onOpenChange={(o) => setDialog(o ? 'approve' : null)}
                title="Approve this referral?"
                description={
                  <div className="space-y-2">
                    <p>
                      {r.kind === 'campaign'
                        ? 'The coins fixed when this user joined the campaign are credited now. '
                        : 'Both people get their referral coins now, at the current reward amounts in Settings. '}
                      Coins go straight into their wallets and can't be taken back here.
                    </p>
                    {r.flagged && <p>This referral has fraud signals. Check them before you approve.</p>}
                  </div>
                }
                confirmLabel="Approve and reward"
                onConfirm={async () => {
                  try {
                    const updated = await approveReferral(r.id);
                    done(updated);
                    toast.success(updated.status === 'rewarded' ? 'Approved. Both rewards are credited.' : `Approved. Status: ${referralStatusLabel(updated.status)}.`);
                  } catch (e) {
                    toastError(e, 'Approve failed');
                    if (isApiError(e) && e.status === 409) void q.refetch();
                    throw e;
                  }
                }}
              />
              <RejectDialog referral={r} open={dialog === 'reject'} onOpenChange={(o) => setDialog(o ? 'reject' : null)} onDone={done} />
            </>
          ) : null}
        </div>
      </SheetContent>
    </Dialog>
  );
}
