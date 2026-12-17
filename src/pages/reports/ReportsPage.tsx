import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { ShieldAlert } from 'lucide-react';
import { listReports, type ReportListItem } from '@/api/reports';
import { isApiError } from '@/api/errors';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DataTable } from '@/components/common/DataTable';
import { Pagination, PAGE_SIZES } from '@/components/common/Pagination';
import { PageHeader } from '@/components/common/PageHeader';
import { RelativeTime } from '@/components/common/DateTime';
import { Pill, ReportStatusPill } from '@/components/common/Pill';
import { EmptyState } from '@/components/common/States';
import { humanize } from '@/lib/format';
import { int, oneOf, str, useUrlState } from '@/lib/urlState';
import { UUID_RE } from '@/lib/utils';
import { REPORT_REASONS, REPORT_STATUSES, sortReports } from './reportMeta';
import { ReportDrawer } from './ReportDrawer';
import { ReportsBackendGap } from './ReportsBackendGap';

const ALL = 'all';
const schema = {
  page: int(1, { min: 1 }),
  limit: int(20, { allowed: PAGE_SIZES }),
  status: oneOf(REPORT_STATUSES),
  reason: oneOf(REPORT_REASONS),
  reported_user_id: str,
  open: str,
};

const columns: ColumnDef<ReportListItem, unknown>[] = [
  {
    id: 'reason',
    header: 'Reason',
    meta: { primary: true },
    cell: ({ row }) =>
      row.original.reason === 'underage_user' ? (
        <Pill tone="rose" icon={<ShieldAlert aria-hidden />}>Child safety</Pill>
      ) : (
        <span className="font-bold">{humanize(row.original.reason)}</span>
      ),
  },
  { id: 'status', header: 'Status', cell: ({ row }) => <ReportStatusPill status={row.original.status} /> },
  { id: 'reported', header: 'Reported account', cell: ({ row }) => row.original.reported_user.name || 'No name' },
  { id: 'reporter', header: 'Reported by', cell: ({ row }) => row.original.reporter.name || 'No name' },
  { id: 'filed', header: 'Filed', cell: ({ row }) => <RelativeTime value={row.original.created_at} /> },
];

export function ReportsPage() {
  const [f, set] = useUrlState(schema);
  const [userText, setUserText] = useState(f.reported_user_id ?? '');
  const reportedUser = f.reported_user_id && UUID_RE.test(f.reported_user_id) ? f.reported_user_id : undefined;
  const query = { status: f.status, reason: f.reason, reported_user_id: reportedUser, page: f.page, limit: f.limit };
  const q = useQuery({ queryKey: ['reports', 'list', query], queryFn: ({ signal }) => listReports(query, signal), placeholderData: keepPreviousData, retry: false });
  const gap = isApiError(q.error) && (q.error.status === 401 || q.error.status === 403);

  return (
    <>
      <PageHeader title="Reports" description="Reports filed by users and hosts. Child-safety reports are listed first among pending ones." />
      <Card className="mb-4 grid gap-3 p-4 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label>Status</Label>
          <Select value={f.status ?? ALL} onValueChange={(v) => set({ status: v === ALL ? undefined : (v as typeof f.status) })}>
            <SelectTrigger aria-label="Status"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Any</SelectItem>
              {REPORT_STATUSES.map((s) => <SelectItem key={s} value={s}>{humanize(s)}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>Reason</Label>
          <Select value={f.reason ?? ALL} onValueChange={(v) => set({ reason: v === ALL ? undefined : (v as typeof f.reason) })}>
            <SelectTrigger aria-label="Reason"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Any</SelectItem>
              {REPORT_REASONS.map((r) => <SelectItem key={r} value={r}>{r === 'underage_user' ? 'Underage user (child safety)' : humanize(r)}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="rep-user">Reported user ID</Label>
          <Input id="rep-user" value={userText} onChange={(e) => setUserText(e.target.value)} onBlur={() => set({ reported_user_id: userText.trim() || undefined })} onKeyDown={(e) => e.key === 'Enter' && set({ reported_user_id: userText.trim() || undefined })} aria-invalid={!!f.reported_user_id && !reportedUser} placeholder="Exact user UUID" />
        </div>
      </Card>
      <Card>
        {gap ? (
          <ReportsBackendGap />
        ) : (
          <>
            <DataTable
              caption="Reports"
              columns={columns}
              data={q.data ? sortReports(q.data.items) : undefined}
              isLoading={q.isLoading}
              error={q.error}
              onRetry={() => q.refetch()}
              getRowId={(r) => r.id}
              onRowClick={(r) => set({ open: r.id, page: f.page })}
              rowLabel={(r) => `Open ${humanize(r.reason)} report`}
              empty={<EmptyState title="No reports" hint="Nothing matches these filters." />}
            />
            {q.data && q.data.items.length > 0 && (
              <Pagination page={q.data.pagination.page} pages={q.data.pagination.total_pages} total={q.data.pagination.total_count} limit={f.limit} onPage={(p) => set({ page: p })} onLimit={(l) => set({ limit: l })} />
            )}
          </>
        )}
      </Card>
      {f.open && UUID_RE.test(f.open) && <ReportDrawer id={f.open} onClose={() => set({ open: undefined, page: f.page })} />}
    </>
  );
}
