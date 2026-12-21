import { useState, type ReactNode } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { getHostEarnings, listHostEarningEntries, listPayouts, type HostEarningEntry, type Payout } from '@/api/payouts';
import { isApiError } from '@/api/errors';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { DataTable } from '@/components/common/DataTable';
import { ExactTime, RelativeTime } from '@/components/common/DateTime';
import { IdChip } from '@/components/common/CopyButton';
import { Rupees } from '@/components/common/Money';
import { Pagination } from '@/components/common/Pagination';
import { Pill, type Tone } from '@/components/common/Pill';
import { EmptyState, ErrorState } from '@/components/common/States';
import { formatNumber, humanize } from '@/lib/format';
import { BLOCKED_REASON, PayoutSheet, PayoutStatusPill } from '@/pages/payouts/PayoutSheet';

const PAGE = 10;

const ENTRY_STATE: Record<HostEarningEntry['state'], { tone: Tone; label: string }> = {
  on_hold: { tone: 'lilac', label: 'On hold' },
  available: { tone: 'lagoon', label: 'Available' },
  reversed: { tone: 'mute', label: 'Reversed' },
};

function Balance({ label, value, hint, tone }: { label: string; value: string | number; hint?: ReactNode; tone?: 'marigold' }) {
  return (
    <div className="rounded-control border border-line/60 p-3">
      <p className="text-xs font-bold uppercase tracking-wide text-mute">{label}</p>
      <Rupees value={value} className={`mt-1 block font-display text-xl font-extrabold ${tone === 'marigold' ? 'text-marigold' : ''}`} />
      {hint && <p className="mt-0.5 text-xs text-soft">{hint}</p>}
    </div>
  );
}

function PayoutHistory({ hostId, onOpen }: { hostId: string; onOpen: (p: Payout) => void }) {
  const [page, setPage] = useState(1);
  const query = { host_id: hostId, page, page_size: PAGE };
  const q = useQuery({ queryKey: ['payouts', 'list', query], queryFn: ({ signal }) => listPayouts(query, signal), placeholderData: keepPreviousData });
  const columns: ColumnDef<Payout, unknown>[] = [
    { id: 'amount', header: 'Amount', meta: { primary: true }, cell: ({ row }) => <Rupees value={row.original.amount_inr} /> },
    { id: 'status', header: 'Status', cell: ({ row }) => <PayoutStatusPill status={row.original.status} /> },
    { id: 'requested', header: 'Requested', cell: ({ row }) => <ExactTime value={row.original.created_at} /> },
    { id: 'utr', header: 'UTR', meta: { hideOnMobile: true }, cell: ({ row }) => (row.original.utr ? <span className="font-mono text-xs">{row.original.utr}</span> : <span className="text-mute">—</span>) },
  ];
  const d = q.data;
  return (
    <>
      <DataTable
        caption="Host's payouts"
        columns={columns}
        data={d?.items}
        isLoading={q.isLoading}
        error={q.error}
        onRetry={() => q.refetch()}
        getRowId={(p) => p.id}
        onRowClick={onOpen}
        rowLabel={(p) => `Open payout of ₹${p.amount_inr}`}
        empty={<EmptyState title="No payouts yet" className="py-8" />}
      />
      {d && d.pagination.total > PAGE && <Pagination page={page} pages={d.pagination.total_pages} total={d.pagination.total} limit={PAGE} onPage={setPage} />}
    </>
  );
}

function EarningEntries({ userId }: { userId: string }) {
  const [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: ['host-earnings', 'entries', userId, page],
    queryFn: ({ signal }) => listHostEarningEntries(userId, { page, page_size: PAGE }, signal),
    placeholderData: keepPreviousData,
  });
  const columns: ColumnDef<HostEarningEntry, unknown>[] = [
    { id: 'when', header: 'Earned', meta: { primary: true }, cell: ({ row }) => <ExactTime value={row.original.created_at} /> },
    { id: 'amount', header: 'Amount', meta: { className: 'text-right' }, cell: ({ row }) => <Rupees value={row.original.amount_inr} /> },
    { id: 'state', header: 'State', cell: ({ row }) => <Pill tone={ENTRY_STATE[row.original.state].tone}>{ENTRY_STATE[row.original.state].label}</Pill> },
    { id: 'available', header: 'Available from', meta: { hideOnMobile: true }, cell: ({ row }) => <ExactTime value={row.original.available_at} /> },
    {
      id: 'call',
      header: 'Call · minute',
      meta: { hideOnMobile: true },
      cell: ({ row }) => (
        <span className="inline-flex items-center gap-1.5">
          <IdChip id={row.original.call_id} /> · {formatNumber(row.original.billing_interval + 1)}
        </span>
      ),
    },
  ];
  const d = q.data;
  return (
    <>
      <DataTable
        caption="Earnings ledger"
        columns={columns}
        data={d?.items}
        isLoading={q.isLoading}
        error={q.error}
        onRetry={() => q.refetch()}
        getRowId={(e) => e.id}
        empty={<EmptyState title="No earnings yet" hint="Each billed call minute adds an entry." className="py-8" />}
      />
      {d && d.pagination.total > PAGE && <Pagination page={page} pages={d.pagination.total_pages} total={d.pagination.total} limit={PAGE} onPage={setPage} />}
    </>
  );
}

/** Host earnings, payout eligibility, payouts and ledger. Renders nothing for users who aren't hosts. */
export function UserHostEarningsCard({ userId, bare }: { userId: string; bare?: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['host-earnings', 'detail', userId], queryFn: ({ signal }) => getHostEarnings(userId, signal) });

  if (isApiError(q.error) && q.error.status === 404) return null; // not a host
  const d = q.data;
  const eligibility = d && (d.can_request ? <Pill tone="lagoon">Can request a payout</Pill> : <Pill tone="mute">{BLOCKED_REASON[d.blocked_reason ?? ''] ?? 'Can’t request a payout'}</Pill>);

  const body = (
    <>
        {q.isLoading ? (
          <Skeleton className="h-40" />
        ) : q.error ? (
          <ErrorState error={q.error} onRetry={() => q.refetch()} className="py-6" />
        ) : d ? (
          <div className="space-y-5">
            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
              <Balance label="Available now" value={d.available_inr} tone="marigold" hint={`Minimum payout ₹${d.minimum_inr}`} />
              <Balance label="On hold" value={d.on_hold_inr} hint={`${d.earnings_hold_days}-day hold`} />
              <Balance label="In payouts" value={d.in_payout_inr} />
              <Balance label="Withdrawn" value={d.withdrawn_inr} />
              <Balance label="Total earned" value={d.total_earned_inr} hint={d.last_earned_at ? <>Last <RelativeTime value={d.last_earned_at} /></> : 'Nothing yet'} />
            </div>
            <dl className="grid gap-x-8 gap-y-1 text-sm sm:grid-cols-2">
              <div>
                <dt className="inline text-soft">KYC: </dt>
                <dd className="inline">
                  <Pill tone={d.kyc_status === 'VERIFIED' ? 'lagoon' : 'mute'}>{humanize(d.kyc_status.toLowerCase())}</Pill>
                </dd>
              </div>
              <div>
                <dt className="inline text-soft">Pays to: </dt>
                <dd className="inline font-mono">{d.destination_vpa ?? <span className="font-sans text-mute">No verified UPI ID</span>}</dd>
              </div>
            </dl>
            {d.open_payout && (
              <button
                type="button"
                onClick={() => setOpen(d.open_payout!.id)}
                className="flex w-full flex-wrap items-center justify-between gap-3 rounded-control border border-marigold/40 bg-marigold/[.06] p-3 text-left hover:bg-marigold/[.1]"
              >
                <span className="text-sm">
                  Open payout of <Rupees value={d.open_payout.amount_inr} />, requested <RelativeTime value={d.open_payout.created_at} />
                </span>
                <PayoutStatusPill status={d.open_payout.status} />
              </button>
            )}
            <Tabs defaultValue="payouts">
              <TabsList>
                <TabsTrigger value="payouts">Payouts</TabsTrigger>
                <TabsTrigger value="ledger">Earnings ledger</TabsTrigger>
              </TabsList>
              <TabsContent value="payouts" className="pt-0">
                <PayoutHistory hostId={d.host_id} onOpen={(p) => setOpen(p.id)} />
              </TabsContent>
              <TabsContent value="ledger" className="pt-0">
                <EarningEntries userId={userId} />
              </TabsContent>
            </Tabs>
          </div>
        ) : null}
      {open && <PayoutSheet payoutId={open} onClose={() => setOpen(null)} />}
    </>
  );

  if (bare) {
    return (
      <div role="region" aria-label="Host earnings" className="space-y-4">
        {eligibility}
        {body}
      </div>
    );
  }
  return (
    <Card role="region" aria-label="Host earnings">
      <CardHeader>
        <CardTitle>Host earnings</CardTitle>
        {eligibility}
      </CardHeader>
      <CardContent>{body}</CardContent>
    </Card>
  );
}
