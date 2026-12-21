import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { CheckCircle2, RefreshCw, XCircle } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import { approvePayout, getHostEarnings, getPayout, refreshPayout, rejectPayout, type Payout, type PayoutStatus } from '@/api/payouts';
import { isApiError } from '@/api/errors';
import { Can } from '@/auth/Can';
import { Button } from '@/components/ui/button';
import { Dialog, SheetContent } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { IdChip, CopyButton } from '@/components/common/CopyButton';
import { ExactTime } from '@/components/common/DateTime';
import { Field } from '@/components/common/Field';
import { Rupees } from '@/components/common/Money';
import { Pill, type Tone } from '@/components/common/Pill';
import { ErrorState } from '@/components/common/States';
import { applyServerErrors, toastError } from '@/lib/forms';
import { humanize } from '@/lib/format';

const STATUS: Record<PayoutStatus, { tone: Tone; label: string }> = {
  PENDING_APPROVAL: { tone: 'marigold', label: 'Awaiting approval' },
  PROCESSING: { tone: 'lilac', label: 'Processing' },
  PAID: { tone: 'lagoon', label: 'Paid' },
  FAILED: { tone: 'rose', label: 'Failed' },
  REJECTED: { tone: 'rose', label: 'Rejected' },
  CANCELLED: { tone: 'mute', label: 'Cancelled by host' },
  REVERSED: { tone: 'rose', label: 'Reversed' },
};

export function payoutStatusLabel(status: PayoutStatus): string {
  return STATUS[status]?.label ?? humanize(status.toLowerCase());
}

export function PayoutStatusPill({ status }: { status: PayoutStatus }) {
  const s = STATUS[status] ?? { tone: 'mute' as Tone, label: status };
  return <Pill tone={s.tone}>{s.label}</Pill>;
}

export const BLOCKED_REASON: Record<string, string> = {
  PAYOUTS_DISABLED: 'Payouts are switched off on the server',
  KYC_REQUIRED: 'KYC is not verified',
  PAYOUT_IN_PROGRESS: 'A payout is already open',
  BELOW_MINIMUM: 'Available balance is below the minimum',
};

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-line/50 py-2 last:border-0">
      <dt className="text-sm text-soft">{label}</dt>
      <dd className="min-w-0 break-words text-right text-sm">{children ?? <span className="text-mute">—</span>}</dd>
    </div>
  );
}

const rejectSchema = z.object({
  reason: z.string().trim().min(3, 'At least 3 characters').max(500, 'At most 500 characters'),
});
type RejectValues = z.infer<typeof rejectSchema>;

function RejectDialog({ payout, open, onOpenChange, onDone }: { payout: Payout; open: boolean; onOpenChange: (o: boolean) => void; onDone: (p: Payout) => void }) {
  const { register, handleSubmit, formState, setError, watch, reset } = useForm<RejectValues>({ resolver: zodResolver(rejectSchema), defaultValues: { reason: '' } });
  const len = watch('reason').length;
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(o) => {
        if (!o) reset();
        onOpenChange(o);
      }}
      title="Reject payout"
      description={
        <>
          <Rupees value={payout.amount_inr} /> goes back to the host's available balance. The host sees your reason.
        </>
      }
      confirmLabel="Reject payout"
      danger
      onConfirm={() =>
        new Promise<void>((resolve, reject) => {
          void handleSubmit(
            async (v) => {
              try {
                const updated = await rejectPayout(payout.id, v.reason.trim());
                toast.success('Payout rejected.');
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
      <Field label="Reason (shown to the host)" error={formState.errors.reason?.message} hint={`${len}/500`}>
        <Textarea {...register('reason')} maxLength={500} placeholder="e.g. UPI name doesn't match the PAN" />
      </Field>
    </ConfirmDialog>
  );
}

/** Earnings snapshot next to a payout so the reviewer sees what the host has. */
function HostSnapshot({ userId }: { userId: string }) {
  const q = useQuery({ queryKey: ['host-earnings', 'detail', userId], queryFn: ({ signal }) => getHostEarnings(userId, signal) });
  if (q.isLoading) return <Skeleton className="h-20" />;
  if (!q.data) return null;
  const d = q.data;
  return (
    <dl>
      <Row label="KYC">
        <Pill tone={d.kyc_status === 'VERIFIED' ? 'lagoon' : 'rose'}>{humanize(d.kyc_status.toLowerCase())}</Pill>
      </Row>
      <Row label="Available now">
        <Rupees value={d.available_inr} />
      </Row>
      <Row label="In payouts">
        <Rupees value={d.in_payout_inr} />
      </Row>
      <Row label="Withdrawn so far">
        <Rupees value={d.withdrawn_inr} />
      </Row>
      <Row label="Total earned">
        <Rupees value={d.total_earned_inr} />
      </Row>
    </dl>
  );
}

/** One payout: details, host balance, and the review actions. */
export function PayoutSheet({ payoutId, onClose }: { payoutId: string; onClose: () => void }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['payouts', 'detail', payoutId], queryFn: ({ signal }) => getPayout(payoutId, signal) });
  const [dialog, setDialog] = useState<null | 'approve' | 'reject'>(null);
  const p = q.data;

  const done = (updated: Payout) => {
    qc.setQueryData(['payouts', 'detail', payoutId], updated);
    void qc.invalidateQueries({ queryKey: ['payouts'] });
    void qc.invalidateQueries({ queryKey: ['host-earnings'] });
  };

  const refresh = useMutation({
    mutationFn: () => refreshPayout(payoutId),
    onSuccess: (updated) => {
      done(updated);
      toast.info(`Cashfree says: ${payoutStatusLabel(updated.status)}${updated.provider_status_code ? ` (${humanize(updated.provider_status_code.toLowerCase())})` : ''}.`);
    },
    onError: (e) => toastError(e, "Couldn't check the transfer"),
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <SheetContent aria-describedby={undefined}>
        <div className="border-b border-line p-6 pr-14">
          <DialogPrimitive.Title className="font-display text-xl font-bold">Payout</DialogPrimitive.Title>
          <p className="mt-1 text-sm text-soft">
            <IdChip id={payoutId} />
          </p>
        </div>
        <div className="space-y-6 p-6">
          {q.isLoading ? (
            <Skeleton className="h-64" />
          ) : q.error ? (
            <ErrorState error={q.error} onRetry={() => q.refetch()} />
          ) : p ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Rupees value={p.amount_inr} className="font-display text-3xl font-extrabold" />
                <PayoutStatusPill status={p.status} />
              </div>

              {(p.rejection_reason || p.failure_reason) && (
                <p role="note" className="rounded-control border border-rose/40 bg-rose/[.08] p-3 text-sm">
                  {p.rejection_reason ? `Rejected: ${p.rejection_reason}` : `Cashfree: ${humanize(p.failure_reason!.toLowerCase())}`}
                </p>
              )}

              <Can permission="payouts.manage">
                <div className="flex flex-wrap gap-2">
                  {p.status === 'PENDING_APPROVAL' && (
                    <>
                      <Button variant="primary" onClick={() => setDialog('approve')}>
                        <CheckCircle2 /> Approve and send
                      </Button>
                      <Button variant="danger" onClick={() => setDialog('reject')}>
                        <XCircle /> Reject
                      </Button>
                    </>
                  )}
                  {(p.status === 'PROCESSING' || p.status === 'PAID') && (
                    <Button onClick={() => refresh.mutate()} loading={refresh.isPending}>
                      <RefreshCw /> Check status with Cashfree
                    </Button>
                  )}
                </div>
              </Can>

              <section>
                <h3 className="mb-1 text-xs font-bold uppercase tracking-wide text-mute">Paid to</h3>
                <dl>
                  <Row label="Name at bank">{p.beneficiary_name}</Row>
                  <Row label="UPI ID">
                    <span className="inline-flex items-center gap-1 font-mono">
                      {p.vpa}
                      <CopyButton value={p.vpa} label="Copy UPI ID" />
                    </span>
                  </Row>
                  <Can permission="users.read">
                    <Row label="Host">
                      <Link to={`/users/${p.user_id}`} className="font-bold text-rose hover:underline" onClick={onClose}>
                        Open user
                      </Link>
                    </Row>
                  </Can>
                </dl>
              </section>

              <section>
                <h3 className="mb-1 text-xs font-bold uppercase tracking-wide text-mute">Host's balance now</h3>
                <HostSnapshot userId={p.user_id} />
              </section>

              <section>
                <h3 className="mb-1 text-xs font-bold uppercase tracking-wide text-mute">Timeline</h3>
                <dl>
                  <Row label="Requested">
                    <ExactTime value={p.created_at} />
                  </Row>
                  <Row label="Reviewed">{p.reviewed_at ? <ExactTime value={p.reviewed_at} /> : null}</Row>
                  <Row label="Reviewed by">{p.reviewed_by_admin_id ? <IdChip id={p.reviewed_by_admin_id} /> : null}</Row>
                  <Row label="Transfer started">{p.processing_started_at ? <ExactTime value={p.processing_started_at} /> : null}</Row>
                  <Row label="Completed">{p.completed_at ? <ExactTime value={p.completed_at} /> : null}</Row>
                  <Row label="Last checked">{p.last_checked_at ? <ExactTime value={p.last_checked_at} /> : null}</Row>
                </dl>
              </section>

              <section>
                <h3 className="mb-1 text-xs font-bold uppercase tracking-wide text-mute">Cashfree</h3>
                <dl>
                  <Row label="Environment">
                    <Pill tone={p.environment === 'production' ? 'rose' : 'lilac'}>{humanize(p.environment)}</Pill>
                  </Row>
                  <Row label="Bank reference (UTR)">{p.utr ? <span className="font-mono">{p.utr}</span> : null}</Row>
                  <Row label="Provider status">{p.provider_status ? `${p.provider_status}${p.provider_status_code ? ` · ${p.provider_status_code}` : ''}` : null}</Row>
                  <Row label="Our transfer ID">
                    <span className="font-mono text-xs">{p.transfer_id}</span>
                  </Row>
                  <Row label="Cashfree transfer ID">{p.cf_transfer_id ? <span className="font-mono text-xs">{p.cf_transfer_id}</span> : null}</Row>
                </dl>
              </section>

              <ConfirmDialog
                open={dialog === 'approve'}
                onOpenChange={(o) => setDialog(o ? 'approve' : null)}
                title="Send this payout?"
                description={
                  <div className="space-y-2">
                    <p>
                      This sends <Rupees value={p.amount_inr} /> to <span className="font-mono">{p.vpa}</span> ({p.beneficiary_name}) through Cashfree
                      {p.environment === 'production' ? '. This is real money and it can’t be undone.' : ' (sandbox).'}
                    </p>
                    <p>Check the UPI name matches the host before you approve.</p>
                  </div>
                }
                confirmLabel={`Send ${p.amount_inr ? `₹${p.amount_inr}` : 'payout'}`}
                onConfirm={async () => {
                  try {
                    const updated = await approvePayout(p.id);
                    done(updated);
                    if (updated.status === 'PAID') toast.success('Paid. The bank confirmed the transfer.');
                    else if (updated.status === 'FAILED') toast.error(`Transfer failed${updated.failure_reason ? `: ${humanize(updated.failure_reason.toLowerCase())}` : ''}. The amount is back in the host's balance.`);
                    else toast.info('Sent to Cashfree. It’s processing; check back for the bank’s result.');
                  } catch (e) {
                    toastError(e, isApiError(e) && e.status === 503 ? 'Payouts are not set up on the server' : 'Approve failed');
                    if (isApiError(e) && e.status === 409) void q.refetch();
                    throw e;
                  }
                }}
              />
              <RejectDialog payout={p} open={dialog === 'reject'} onOpenChange={(o) => setDialog(o ? 'reject' : null)} onDone={done} />
            </>
          ) : null}
        </div>
      </SheetContent>
    </Dialog>
  );
}
