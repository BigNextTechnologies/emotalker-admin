import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import type { ReactNode } from 'react';
import { getReport, listReportActions, updateReport, type ReportDetail } from '@/api/reports';
import type { ReportStatus } from '@/api/types';
import { isApiError } from '@/api/errors';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/input';
import { Dialog, SheetContent } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Skeleton } from '@/components/ui/skeleton';
import { Field } from '@/components/common/Field';
import { ExactTime } from '@/components/common/DateTime';
import { IdChip } from '@/components/common/CopyButton';
import { Pill, ReportStatusPill } from '@/components/common/Pill';
import { EmptyState, ErrorState } from '@/components/common/States';
import { humanize } from '@/lib/format';
import { applyServerErrors } from '@/lib/forms';
import { initials } from '@/lib/utils';
import { ModerateForm } from './ModerateForm';
import { REPORT_STATUSES } from './reportMeta';
import { ReportsBackendGap } from './ReportsBackendGap';

function Account({ title, a }: { title: string; a: ReportDetail['reporter'] }) {
  return (
    <div className="rounded-control border border-line p-3">
      <p className="mb-2 text-xs font-bold uppercase tracking-wide text-mute">{title}</p>
      <div className="flex items-center gap-3">
        {a.profile_picture ? (
          <img src={a.profile_picture} alt="" referrerPolicy="no-referrer" className="size-10 rounded-full object-cover" />
        ) : (
          <span aria-hidden className="inline-flex size-10 items-center justify-center rounded-full bg-line font-bold">{initials(a.name)}</span>
        )}
        <div className="min-w-0">
          <Link to={`/users/${a.id}`} className="block truncate font-bold text-cream hover:underline">{a.name || 'No name'}</Link>
          <Pill tone={a.is_active ? 'lagoon' : 'mute'}>{a.is_active ? 'Active' : 'Inactive'}</Pill>
        </div>
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b border-line/50 py-2 text-sm last:border-0">
      <dt className="text-soft">{label}</dt>
      <dd className="min-w-0 break-words text-right">{children ?? <span className="text-mute">—</span>}</dd>
    </div>
  );
}

function ReviewForm({ report }: { report: ReportDetail }) {
  const qc = useQueryClient();
  const { register, handleSubmit, setValue, watch, setError, formState } = useForm<{ status: ReportStatus; admin_notes: string }>({
    values: { status: report.status, admin_notes: report.admin_notes ?? '' },
  });
  const onSubmit = handleSubmit(async (v) => {
    const body: { status?: ReportStatus; admin_notes?: string } = {};
    if (v.status !== report.status) body.status = v.status;
    if (v.admin_notes !== (report.admin_notes ?? '')) body.admin_notes = v.admin_notes;
    if (!Object.keys(body).length) {
      setError('root.server', { message: 'Change the status or the notes first.' });
      return;
    }
    if ((v.admin_notes ?? '').length > 5000) {
      setError('admin_notes', { message: 'At most 5000 characters' });
      return;
    }
    try {
      const res = await updateReport(report.id, body);
      toast.success(res.message);
      await qc.invalidateQueries({ queryKey: ['reports'] });
    } catch (e) {
      if (isApiError(e) && e.status === 409) {
        toast.error("This conflicts with the report's current state. Refreshed.");
        await qc.invalidateQueries({ queryKey: ['reports'] });
        return;
      }
      applyServerErrors(e, setError, ['status', 'admin_notes']);
    }
  });
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {formState.errors.root?.server && <p role="alert" className="text-sm font-semibold text-[#FFB3C1]">{formState.errors.root.server.message}</p>}
      <Field label="Status" error={formState.errors.status?.message}>
        <Select value={watch('status')} onValueChange={(v) => setValue('status', v as ReportStatus, { shouldDirty: true })}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            {REPORT_STATUSES.map((s) => <SelectItem key={s} value={s}>{humanize(s)}</SelectItem>)}
          </SelectContent>
        </Select>
      </Field>
      <Field label="Admin notes" error={formState.errors.admin_notes?.message} hint="Up to 5000 characters.">
        <Textarea maxLength={5000} {...register('admin_notes')} />
      </Field>
      <Button type="submit" loading={formState.isSubmitting}>Save review</Button>
    </form>
  );
}

function History({ id }: { id: string }) {
  const q = useQuery({ queryKey: ['reports', id, 'actions'], queryFn: ({ signal }) => listReportActions(id, { page: 1, limit: 100 }, signal) });
  if (q.isLoading) return <Skeleton className="h-32" />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data?.items.length) return <EmptyState title="No actions yet" />;
  return (
    <ol className="relative space-y-5 border-l border-line pl-6">
      {q.data.items.map((a) => (
        <li key={a.id} className="relative">
          <span aria-hidden className="absolute -left-[31px] top-1 size-3 rounded-full border-2 border-surface bg-lilac" />
          <p className="font-bold">{humanize(a.action)}</p>
          <p className="text-xs text-soft"><ExactTime value={a.created_at} /> · admin <IdChip id={a.admin_id} /></p>
          <p className="mt-1 text-sm">{a.reason}</p>
          <p className="mt-1 text-xs text-soft">{humanize(a.previous_status)} → {humanize(a.new_status)}{a.new_suspended_until && <> · suspended until <ExactTime value={a.new_suspended_until} /></>}</p>
        </li>
      ))}
    </ol>
  );
}

export function ReportDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const q = useQuery({ queryKey: ['reports', id], queryFn: ({ signal }) => getReport(id, signal) });
  const r = q.data?.data;
  const gap = isApiError(q.error) && (q.error.status === 401 || q.error.status === 403);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <SheetContent aria-describedby={undefined}>
        <div className="border-b border-line p-6 pr-14">
          <DialogPrimitive.Title className="font-display text-xl font-bold">Report</DialogPrimitive.Title>
          {r && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <ReportStatusPill status={r.status} />
              {r.reason === 'underage_user' ? <Pill tone="rose">Child safety</Pill> : <Pill tone="cream">{humanize(r.reason)}</Pill>}
              <IdChip id={r.id} />
            </div>
          )}
        </div>
        <div className="p-6">
          {q.isLoading ? (
            <Skeleton className="h-64" />
          ) : gap ? (
            <ReportsBackendGap />
          ) : q.error || !r ? (
            <ErrorState error={q.error} onRetry={() => q.refetch()} />
          ) : (
            <Tabs defaultValue="details">
              <TabsList>
                <TabsTrigger value="details">Details</TabsTrigger>
                <TabsTrigger value="moderate">Moderate</TabsTrigger>
                <TabsTrigger value="history">History</TabsTrigger>
              </TabsList>
              <TabsContent value="details" className="space-y-5">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Account title="Reported by" a={r.reporter} />
                  <Account title="Reported account" a={r.reported_user} />
                </div>
                <dl>
                  <Row label="Filed"><ExactTime value={r.created_at} /></Row>
                  <Row label="Call">{r.call_id ? <IdChip id={r.call_id} /> : null}</Row>
                  <Row label="Description">{r.description}</Row>
                  <Row label="Reviewed by">{r.reviewed_by ? <IdChip id={r.reviewed_by} /> : null}</Row>
                  <Row label="Reviewed at">{r.reviewed_at ? <ExactTime value={r.reviewed_at} /> : null}</Row>
                </dl>
                <ReviewForm report={r} />
              </TabsContent>
              <TabsContent value="moderate"><ModerateForm reportId={r.id} /></TabsContent>
              <TabsContent value="history"><History id={r.id} /></TabsContent>
            </Tabs>
          )}
        </div>
      </SheetContent>
    </Dialog>
  );
}
