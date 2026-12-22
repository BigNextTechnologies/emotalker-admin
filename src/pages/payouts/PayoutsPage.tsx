import { useState } from 'react';
import { Link } from 'react-router-dom';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import {
  listHostEarnings,
  listPayouts,
  PAYOUT_STATUSES,
  type HostEarningsRow,
  type HostEarningsSort,
  type Payout,
} from '@/api/payouts';
import { useCan } from '@/auth/AuthProvider';
import { Can } from '@/auth/Can';
import { UserHostEarningsCard } from '@/pages/users/UserHostEarningsCard';
import { Card } from '@/components/ui/card';
import { isApiError } from '@/api/errors';
import { Dialog, SheetContent } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { DataTable } from '@/components/common/DataTable';
import { ExactTime, RelativeTime } from '@/components/common/DateTime';
import { Rupees } from '@/components/common/Money';
import { PageHeader } from '@/components/common/PageHeader';
import { PAGE_SIZES, Pagination } from '@/components/common/Pagination';
import { EmptyState } from '@/components/common/States';
import { formatNumber } from '@/lib/format';
import { int, oneOf, oneOfDefault, str, useUrlState } from '@/lib/urlState';
import { PayoutSheet, PayoutStatusPill, payoutStatusLabel } from './PayoutSheet';

const TABS = ['queue', 'all', 'hosts'] as const;
const SORTS: { value: HostEarningsSort; label: string }[] = [
  { value: 'available', label: 'Available now' },
  { value: 'total_earned', label: 'Total earned' },
  { value: 'on_hold', label: 'On hold' },
  { value: 'in_payout', label: 'In payouts' },
  { value: 'withdrawn', label: 'Withdrawn' },
  { value: 'last_earned_at', label: 'Last earned' },
];
const ALL = '__all';

const urlSchema = {
  tab: oneOfDefault(TABS, 'queue'),
  page: int(1, { min: 1 }),
  limit: int(20, { allowed: PAGE_SIZES }),
  status: oneOf(PAYOUT_STATUSES),
  search: str,
  sort: oneOfDefault(SORTS.map((s) => s.value), 'available'),
};

function payoutColumns(showStatus: boolean): ColumnDef<Payout, unknown>[] {
  return [
    {
      id: 'host',
      header: 'Host',
      meta: { primary: true },
      cell: ({ row }) => (
        <div className="min-w-0">
          <p className="font-bold">{row.original.beneficiary_name}</p>
          <p className="truncate font-mono text-xs text-soft">{row.original.vpa}</p>
        </div>
      ),
    },
    { id: 'amount', header: 'Amount', meta: { className: 'text-right' }, cell: ({ row }) => <Rupees value={row.original.amount_inr} /> },
    ...(showStatus ? [{ id: 'status', header: 'Status', cell: ({ row }: { row: { original: Payout } }) => <PayoutStatusPill status={row.original.status} /> }] : []),
    { id: 'requested', header: 'Requested', cell: ({ row }) => <RelativeTime value={row.original.created_at} /> },
    ...(showStatus
      ? [
          { id: 'updated', header: 'Last change', meta: { hideOnMobile: true }, cell: ({ row }: { row: { original: Payout } }) => <ExactTime value={row.original.updated_at} /> },
          { id: 'utr', header: 'UTR', meta: { hideOnMobile: true }, cell: ({ row }: { row: { original: Payout } }) => (row.original.utr ? <span className="font-mono text-xs">{row.original.utr}</span> : <span className="text-mute">—</span>) },
        ]
      : []),
  ];
}

function PayoutTable({ status, showStatus, onOpen }: { status?: Payout['status']; showStatus: boolean; onOpen: (p: Payout) => void }) {
  const [f, set] = useUrlState(urlSchema);
  const query = { status, page: f.page, page_size: f.limit };
  const q = useQuery({ queryKey: ['payouts', 'list', query], queryFn: ({ signal }) => listPayouts(query, signal), placeholderData: keepPreviousData });
  const d = q.data;
  return (
    <Card>
      <DataTable
        caption={status === 'PENDING_APPROVAL' ? 'Payouts awaiting approval' : 'Payouts'}
        columns={payoutColumns(showStatus)}
        data={d?.items}
        isLoading={q.isLoading}
        error={q.error}
        onRetry={() => q.refetch()}
        getRowId={(p) => p.id}
        onRowClick={onOpen}
        rowLabel={(p) => `Open payout of ₹${p.amount_inr} to ${p.beneficiary_name}`}
        empty={
          status === 'PENDING_APPROVAL' ? (
            <EmptyState title="Nothing to review" hint="Payout requests from hosts show here until someone approves or rejects them." />
          ) : (
            <EmptyState title="No payouts" hint={status ? `No payouts are ${payoutStatusLabel(status).toLowerCase()}.` : 'Hosts haven’t requested any payouts yet.'} />
          )
        }
      />
      {d && d.items.length > 0 && (
        <Pagination page={d.pagination.page} pages={d.pagination.total_pages} total={d.pagination.total} limit={f.limit} onPage={(p) => set({ page: p })} onLimit={(l) => set({ limit: l })} />
      )}
    </Card>
  );
}

function Total({ label, value, tone }: { label: string; value: string | number | null | undefined; tone?: 'marigold' }) {
  return (
    <Card className="p-4">
      <p className="text-xs font-bold uppercase tracking-wide text-mute">{label}</p>
      <Rupees value={value} className={`mt-1.5 block font-display text-xl font-extrabold ${tone === 'marigold' ? 'text-marigold' : ''}`} />
    </Card>
  );
}

function HostSheet({ host, onClose }: { host: HostEarningsRow; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <SheetContent aria-describedby={undefined} className="sm:max-w-3xl">
        <div className="border-b border-line p-6 pr-14">
          <DialogPrimitive.Title className="font-display text-xl font-bold">{host.display_name || host.name || 'Host'}</DialogPrimitive.Title>
          <p className="mt-1 text-sm text-soft">
            {host.email}
            <Can permission="users.read">
              {' · '}
              <Link to={`/users/${host.user_id}`} className="font-bold text-rose hover:underline">
                Open user
              </Link>
            </Can>
          </p>
        </div>
        <div className="p-6">
          <UserHostEarningsCard userId={host.user_id} bare />
        </div>
      </SheetContent>
    </Dialog>
  );
}

function HostEarningsTab() {
  const [f, set] = useUrlState(urlSchema);
  const [host, setHost] = useState<HostEarningsRow | null>(null);
  const query = { search: f.search, sort: f.sort, page: f.page, page_size: f.limit };
  const q = useQuery({ queryKey: ['host-earnings', 'list', query], queryFn: ({ signal }) => listHostEarnings(query, signal), placeholderData: keepPreviousData });
  const d = q.data;
  // The list route never answers 404, so a 404 means the API predates it.
  const notDeployed = isApiError(q.error) && q.error.status === 404;

  const columns: ColumnDef<HostEarningsRow, unknown>[] = [
    {
      id: 'host',
      header: 'Host',
      meta: { primary: true },
      cell: ({ row }) => (
        <div className="min-w-0">
          <p className="font-bold">{row.original.display_name || row.original.name || 'No name'}</p>
          <p className="truncate text-xs text-soft">{row.original.email}</p>
        </div>
      ),
    },
    { id: 'available', header: 'Available', meta: { className: 'text-right' }, cell: ({ row }) => <Rupees value={row.original.available.inr} className="text-marigold" /> },
    { id: 'on_hold', header: 'On hold', meta: { className: 'text-right' }, cell: ({ row }) => <Rupees value={row.original.on_hold.inr} /> },
    { id: 'in_payout', header: 'In payouts', meta: { className: 'text-right' }, cell: ({ row }) => <Rupees value={row.original.in_payout.inr} /> },
    { id: 'withdrawn', header: 'Withdrawn', meta: { className: 'text-right' }, cell: ({ row }) => <Rupees value={row.original.withdrawn.inr} /> },
    { id: 'total', header: 'Total earned', meta: { className: 'text-right', hideOnMobile: true }, cell: ({ row }) => <Rupees value={row.original.total_earned.inr} /> },
    { id: 'last', header: 'Last earned', meta: { hideOnMobile: true }, cell: ({ row }) => <RelativeTime value={row.original.last_earned_at} /> },
  ];

  if (notDeployed) {
    return (
      <Card>
        <EmptyState
          title="Host earnings need a backend update"
          hint={
            <>
              The API at this address doesn't have <span className="font-mono">/api/v1/admin/host-earnings</span> yet. It's on backend branch{' '}
              <span className="font-mono">feat/admin-host-earnings</span>; once that's merged and deployed, this tab and the earnings card on host user pages
              start working. Reviewing payouts works now.
            </>
          }
        />
      </Card>
    );
  }

  return (
    <>
      <section aria-label="Totals across hosts" className="mb-4 grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
        {d ? (
          <>
            <Card className="p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-mute">Hosts</p>
              <p className="mt-1.5 font-display text-xl font-extrabold tabular">{formatNumber(d.totals.hosts)}</p>
            </Card>
            <Total label="Available now" value={d.totals.available.inr} tone="marigold" />
            <Total label="On hold" value={d.totals.on_hold.inr} />
            <Total label="In payouts" value={d.totals.in_payout.inr} />
            <Total label="Withdrawn" value={d.totals.withdrawn.inr} />
            <Total label="Total earned" value={d.totals.total_earned.inr} />
          </>
        ) : q.isLoading ? (
          Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-20 rounded-card" />)
        ) : null}
      </section>
      <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_220px]">
        <div className="space-y-1.5">
          <Label htmlFor="he-search">Search hosts</Label>
          <Input
            id="he-search"
            type="search"
            defaultValue={f.search ?? ''}
            key={f.search ?? ''}
            placeholder="Name, email or user ID"
            onBlur={(e) => set({ search: e.target.value.trim() || undefined })}
            onKeyDown={(e) => e.key === 'Enter' && set({ search: e.currentTarget.value.trim() || undefined })}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="he-sort">Sort by</Label>
          <Select value={f.sort} onValueChange={(v) => set({ sort: v as HostEarningsSort })}>
            <SelectTrigger id="he-sort" aria-label="Sort by">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SORTS.map((s) => (
                <SelectItem key={s.value} value={s.value}>
                  {s.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <Card>
        <DataTable
          caption="Host earnings"
          columns={columns}
          data={d?.items}
          isLoading={q.isLoading}
          error={q.error}
          onRetry={() => q.refetch()}
          getRowId={(r) => r.host_id}
          onRowClick={setHost}
          rowLabel={(r) => `Open ${r.display_name || r.name || r.email}`}
          empty={<EmptyState title="No hosts" hint={f.search ? 'No host matches this search.' : 'Hosts show here once they sign up.'} />}
        />
        {d && d.items.length > 0 && (
          <Pagination page={d.pagination.page} pages={d.pagination.total_pages} total={d.pagination.total} limit={f.limit} onPage={(p) => set({ page: p })} onLimit={(l) => set({ limit: l })} />
        )}
      </Card>
      {host && <HostSheet host={host} onClose={() => setHost(null)} />}
    </>
  );
}

export function PayoutsPage() {
  const [f, set] = useUrlState(urlSchema);
  const canManage = useCan('payouts.manage');
  const [open, setOpen] = useState<string | null>(null);
  const pending = useQuery({
    queryKey: ['payouts', 'list', { status: 'PENDING_APPROVAL', page: 1, page_size: 1 }],
    queryFn: ({ signal }) => listPayouts({ status: 'PENDING_APPROVAL', page: 1, page_size: 1 }, signal),
  });
  const pendingCount = pending.data?.pagination.total;

  return (
    <>
      <PageHeader
        title="Host payouts"
        description={canManage ? 'Review hosts’ payout requests and see what every host has earned. Amounts in rupees.' : 'Hosts’ payouts and earnings. Your role can view but not approve.'}
      />
      <Tabs value={f.tab} onValueChange={(v) => set({ tab: v === 'queue' ? undefined : (v as (typeof TABS)[number]), status: undefined, search: undefined })}>
        <TabsList>
          <TabsTrigger value="queue">
            To review
            {!!pendingCount && <span className="ml-1.5 rounded-pill bg-marigold/20 px-1.5 text-xs font-bold text-marigold">{formatNumber(pendingCount)}</span>}
          </TabsTrigger>
          <TabsTrigger value="all">All payouts</TabsTrigger>
          <TabsTrigger value="hosts">Host earnings</TabsTrigger>
        </TabsList>
        <TabsContent value="queue">
          <PayoutTable status="PENDING_APPROVAL" showStatus={false} onOpen={(p) => setOpen(p.id)} />
        </TabsContent>
        <TabsContent value="all">
          <div className="mb-4 max-w-xs space-y-1.5">
            <Label htmlFor="po-status">Status</Label>
            <Select value={f.status ?? ALL} onValueChange={(v) => set({ status: v === ALL ? undefined : (v as Payout['status']) })}>
              <SelectTrigger id="po-status" aria-label="Status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Any status</SelectItem>
                {PAYOUT_STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {payoutStatusLabel(s)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <PayoutTable status={f.status} showStatus onOpen={(p) => setOpen(p.id)} />
        </TabsContent>
        <TabsContent value="hosts">
          <HostEarningsTab />
        </TabsContent>
      </Tabs>
      {open && <PayoutSheet payoutId={open} onClose={() => setOpen(null)} />}
      <p className="mt-6 text-xs text-mute">
        How it works: hosts earn per billed minute, held for the hold period, then available. A host with verified KYC requests a payout; approving it sends the money to their verified UPI ID through Cashfree. Every approval and rejection is recorded in the audit log.
      </p>
    </>
  );
}
