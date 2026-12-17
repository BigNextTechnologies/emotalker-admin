import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { ChevronDown, ChevronRight, X } from 'lucide-react';
import { listAdmins, listAuditLogs, type AuditEntry } from '@/api/admins';
import { useCan } from '@/auth/AuthProvider';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DataTable } from '@/components/common/DataTable';
import { Pagination, PAGE_SIZES } from '@/components/common/Pagination';
import { PageHeader } from '@/components/common/PageHeader';
import { ExactTime } from '@/components/common/DateTime';
import { IdChip } from '@/components/common/CopyButton';
import { EmptyState } from '@/components/common/States';
import { formatNumber, istDayEnd, istDayStart } from '@/lib/format';
import { date, int, str, useUrlState } from '@/lib/urlState';
import { UUID_RE } from '@/lib/utils';
import { JsonDiff } from './JsonDiff';

const ALL = 'all';
const schema = {
  page: int(1, { min: 1 }),
  limit: int(50, { allowed: PAGE_SIZES }),
  admin_id: str,
  action: str,
  target_type: str,
  target_id: str,
  from: date,
  to: date,
};


// Actions the backend records today (app/api/routes/admin*.py). The list also learns from loaded data.
const KNOWN_ACTIONS = [
  'admin.create', 'admin.password_reset', 'admin.update',
  'offers.campaign.update', 'offers.generate', 'offers.rule.update', 'offers.settings.update',
  'user.block', 'user.calls.read', 'user.delete', 'user.detail.read', 'user.export', 'user.list',
  'user.transactions.read', 'user.unblock', 'user.update',
];

const TARGET_TYPES = ['user', 'admin', 'user_search', 'user_export', 'offer_settings', 'offer_rule', 'promotional_offer'];

export function AuditLogsPage() {
  const [f, set, reset] = useUrlState(schema);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [targetText, setTargetText] = useState(f.target_id ?? '');
  const canAdmins = useCan('admins.read');

  const query = useMemo(
    () => ({
      admin_id: f.admin_id && UUID_RE.test(f.admin_id) ? f.admin_id : undefined,
      action: f.action,
      target_type: f.target_type,
      target_id: f.target_id,
      date_from: f.from ? istDayStart(f.from) : undefined,
      date_to: f.to ? istDayEnd(f.to) : undefined,
    }),
    [f.admin_id, f.action, f.target_type, f.target_id, f.from, f.to],
  );

  const q = useQuery({ queryKey: ['audit-logs', query], queryFn: ({ signal }) => listAuditLogs(query, signal) });
  const admins = useQuery({ queryKey: ['admins'], queryFn: ({ signal }) => listAdmins(signal), enabled: canAdmins, staleTime: 5 * 60_000 });
  const adminName = useMemo(() => new Map((admins.data ?? []).map((a) => [a.id, a.name])), [admins.data]);
  const actions = useMemo(() => Array.from(new Set([...KNOWN_ACTIONS, ...(q.data ?? []).map((e) => e.action)])).sort(), [q.data]);

  const all = q.data ?? [];
  const pages = Math.max(1, Math.ceil(all.length / f.limit));
  const page = Math.min(f.page, pages);
  const slice = all.slice((page - 1) * f.limit, page * f.limit);
  const hasFilters = Object.values(query).some(Boolean);

  const columns: ColumnDef<AuditEntry, unknown>[] = [
    {
      id: 'expand',
      header: () => <span className="sr-only">Details</span>,
      meta: { hideOnMobile: true, className: 'w-10' },
      cell: ({ row }) => {
        const open = expanded === row.original.id;
        const Icon = open ? ChevronDown : ChevronRight;
        return (
          <Button
            size="icon-sm"
            variant="subtle"
            aria-expanded={open}
            aria-label={open ? 'Hide changes' : 'Show changes'}
            onClick={(e) => {
              e.stopPropagation();
              setExpanded(open ? null : row.original.id);
            }}
          >
            <Icon />
          </Button>
        );
      },
    },
    { id: 'time', header: 'Time (IST)', meta: { primary: true }, cell: ({ row }) => <ExactTime value={row.original.created_at} /> },
    {
      id: 'actor',
      header: 'Actor',
      cell: ({ row }) => {
        const name = adminName.get(row.original.admin_id);
        return name ? <span className="font-bold" title={row.original.admin_id}>{name}</span> : <IdChip id={row.original.admin_id} />;
      },
    },
    { id: 'action', header: 'Action', cell: ({ row }) => <code className="rounded-[8px] bg-night/60 px-2 py-0.5 text-xs">{row.original.action}</code> },
    {
      id: 'target',
      header: 'Target',
      cell: ({ row }) => {
        const { target_type: type, target_id: id } = row.original;
        if (!id) return <span className="text-soft">{type}</span>;
        if (type === 'user' && UUID_RE.test(id))
          return (
            <span className="inline-flex items-center gap-1">
              <Link to={`/users/${id}`} onClick={(e) => e.stopPropagation()} className="font-bold text-rose hover:underline">
                user
              </Link>
              <IdChip id={id} />
            </span>
          );
        if (type === 'admin' && adminName.get(id))
          return (
            <span className="inline-flex items-center gap-1">
              <span className="text-soft">admin</span> <span className="font-bold">{adminName.get(id)}</span>
            </span>
          );
        return (
          <span className="inline-flex items-center gap-1">
            <span className="text-soft">{type}</span>
            {UUID_RE.test(id) ? <IdChip id={id} /> : <span className="font-mono text-xs">{id}</span>}
          </span>
        );
      },
    },
    { id: 'ip', header: 'IP', cell: ({ row }) => <span className="font-mono text-xs text-soft">{row.original.ip_address ?? '—'}</span> },
  ];

  return (
    <>
      <PageHeader title="Audit logs" description="Every write and sensitive read made through the admin API." />
      <Card className="mb-4 p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="space-y-1.5">
            <Label>Actor</Label>
            <Select value={f.admin_id ?? ALL} onValueChange={(v) => set({ admin_id: v === ALL ? undefined : v })}>
              <SelectTrigger aria-label="Actor">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Anyone</SelectItem>
                {(admins.data ?? []).map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="audit-action">Action</Label>
            <Input
              id="audit-action"
              list="audit-actions"
              defaultValue={f.action ?? ''}
              key={f.action ?? ''}
              placeholder="e.g. user.block"
              onBlur={(e) => set({ action: e.target.value.trim() || undefined })}
              onKeyDown={(e) => e.key === 'Enter' && set({ action: e.currentTarget.value.trim() || undefined })}
            />
            <datalist id="audit-actions">
              {actions.map((a) => (
                <option key={a} value={a} />
              ))}
            </datalist>
          </div>
          <div className="space-y-1.5">
            <Label>Target type</Label>
            <Select value={f.target_type ?? ALL} onValueChange={(v) => set({ target_type: v === ALL ? undefined : v })}>
              <SelectTrigger aria-label="Target type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Any</SelectItem>
                {TARGET_TYPES.map((t) => (
                  <SelectItem key={t} value={t}>
                    {t}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="audit-target">Target ID</Label>
            <Input
              id="audit-target"
              value={targetText}
              onChange={(e) => setTargetText(e.target.value)}
              onBlur={() => set({ target_id: targetText.trim() || undefined })}
              onKeyDown={(e) => e.key === 'Enter' && set({ target_id: targetText.trim() || undefined })}
              placeholder="Exact ID"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="audit-from">From (IST)</Label>
            <Input id="audit-from" type="date" value={f.from ?? ''} onChange={(e) => set({ from: e.target.value || undefined })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="audit-to">To (IST)</Label>
            <Input id="audit-to" type="date" value={f.to ?? ''} onChange={(e) => set({ to: e.target.value || undefined })} />
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-soft">
          {q.data && (
            <span className="tabular">
              {formatNumber(all.length)} {all.length === 1 ? 'entry' : 'entries'}
            </span>
          )}
          {hasFilters && (
            <Button
              variant="subtle"
              size="sm"
              onClick={() => {
                setTargetText('');
                reset();
              }}
            >
              <X /> Clear filters
            </Button>
          )}
        </div>
      </Card>
      <Card>
        <DataTable
          caption="Audit log entries"
          columns={columns}
          data={q.data ? slice : undefined}
          isLoading={q.isLoading}
          error={q.error}
          onRetry={() => q.refetch()}
          getRowId={(e) => e.id}
          onRowClick={(e) => setExpanded(expanded === e.id ? null : e.id)}
          rowLabel={(e) => `${e.action}: show changes`}
          isExpanded={(e) => expanded === e.id}
          renderExpanded={(e) => <JsonDiff before={e.before_json} after={e.after_json} />}
          empty={<EmptyState title="No entries" hint={hasFilters ? 'Try a wider date range or fewer filters.' : 'Admin actions will show here.'} />}
        />
        {all.length > 0 && <Pagination page={page} pages={pages} total={all.length} limit={f.limit} onPage={(p) => set({ page: p })} onLimit={(l) => set({ limit: l })} />}
      </Card>
    </>
  );
}
