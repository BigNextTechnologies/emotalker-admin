import { useState } from 'react';
import { Link } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { ArrowRight, FileText, Phone, Video } from 'lucide-react';
import { getUserCalls, getUserTransactions, type UserCall, type UserTransaction } from '@/api/users';
import { DataTable } from '@/components/common/DataTable';
import { Pagination } from '@/components/common/Pagination';
import { ExactTime } from '@/components/common/DateTime';
import { IdChip } from '@/components/common/CopyButton';
import { Coins } from '@/components/common/Money';
import { Pill } from '@/components/common/Pill';
import { EmptyState } from '@/components/common/States';
import { formatDuration, formatNumber, humanize } from '@/lib/format';
import { features } from '@/config/features';
import { useCan } from '@/auth/AuthProvider';
import { Button } from '@/components/ui/button';

function CallLogsCell({ call, userId }: { call: UserCall; userId: string }) {
  if (call.diagnostic_line_count === 0) return <span className="text-mute">—</span>;
  return (
    <Link
      to={`/calls/${call.id}/logs?user=${userId}`}
      className="inline-flex items-center gap-1.5 whitespace-nowrap font-bold text-lagoon hover:underline"
      aria-label={`Open call logs (${call.diagnostic_line_count} lines)`}
    >
      <FileText className="size-4" aria-hidden />
      {formatNumber(call.diagnostic_line_count)} lines
      {call.diagnostic_error_count > 0 && <Pill tone="rose">{formatNumber(call.diagnostic_error_count)} errors</Pill>}
    </Link>
  );
}

const callColumns = (userId: string, canReadLogs = false): ColumnDef<UserCall, unknown>[] => [
  {
    id: 'type',
    header: 'Type',
    meta: { primary: true },
    cell: ({ row }) => {
      const video = row.original.call_type === 'video';
      const Icon = video ? Video : Phone;
      return (
        <span className="inline-flex items-center gap-2 font-bold">
          <Icon className={video ? 'size-4 text-rose' : 'size-4 text-lagoon'} aria-hidden />
          {video ? 'Video' : row.original.call_type === 'audio' ? 'Audio' : humanize(row.original.call_type)}
          {row.original.host_id && row.original.caller_id !== userId ? <Pill tone="lilac">as host</Pill> : null}
        </span>
      );
    },
  },
  { id: 'status', header: 'Status', cell: ({ row }) => humanize(row.original.status) },
  { id: 'host', header: 'Host ID', cell: ({ row }) => <IdChip id={row.original.host_id} /> },
  { id: 'duration', header: 'Duration', meta: { className: 'text-right' }, cell: ({ row }) => <span className="tabular">{formatDuration(row.original.duration_seconds)}</span> },
  { id: 'coins', header: 'Coins charged', meta: { className: 'text-right' }, cell: ({ row }) => <Coins value={row.original.coins_charged} /> },
  { id: 'started', header: 'Started', cell: ({ row }) => <ExactTime value={row.original.started_at ?? row.original.created_at} /> },
  { id: 'ended', header: 'Ended', cell: ({ row }) => <ExactTime value={row.original.ended_at} /> },
  { id: 'reason', header: 'End reason', cell: ({ row }) => humanize(row.original.end_reason) },
  ...(canReadLogs
    ? [{ id: 'logs', header: 'Call logs', cell: ({ row }) => <CallLogsCell call={row.original} userId={userId} /> } satisfies ColumnDef<UserCall, unknown>]
    : []),
];

const txColumns: ColumnDef<UserTransaction, unknown>[] = [
  { id: 'type', header: 'Type', meta: { primary: true }, cell: ({ row }) => <span className="font-bold">{humanize(row.original.transaction_type)}</span> },
  {
    id: 'amount',
    header: 'Amount',
    meta: { className: 'text-right' },
    cell: ({ row }) => {
      const n = row.original.amount_coins;
      const credit = row.original.balance_after >= row.original.balance_before;
      return (
        <span className={`inline-flex items-center gap-1.5 font-bold tabular ${credit ? 'text-lagoon' : 'text-rose'}`}>
          <span aria-hidden className="inline-block size-2.5 rounded-full bg-marigold" />
          {credit ? '+' : '−'}
          {formatNumber(Math.abs(n))} <span className="font-normal text-soft">coins</span>
        </span>
      );
    },
  },
  {
    id: 'balance',
    header: 'Balance',
    meta: { label: 'Before → after' },
    cell: ({ row }) => (
      <span className="whitespace-nowrap tabular text-soft">
        {formatNumber(row.original.balance_before)} → <span className="text-cream">{formatNumber(row.original.balance_after)}</span>
      </span>
    ),
  },
  { id: 'call', header: 'Call', cell: ({ row }) => (row.original.call_id ? <IdChip id={row.original.call_id} /> : <span className="text-mute">—</span>) },
  { id: 'desc', header: 'Description', cell: ({ row }) => row.original.description ?? <span className="text-mute">—</span> },
  { id: 'time', header: 'Time', cell: ({ row }) => <ExactTime value={row.original.created_at} /> },
];

export function UserCallsTab({ userId }: { userId: string }) {
  const canReadLogs = useCan('call_logs.read');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const q = useQuery({
    queryKey: ['users', 'detail', userId, 'calls', page, limit],
    queryFn: ({ signal }) => getUserCalls(userId, { page, limit }, signal),
    placeholderData: keepPreviousData,
  });
  const d = q.data?.data;
  return (
    <>
      <DataTable
        caption="Calls"
        columns={callColumns(userId, canReadLogs)}
        data={d?.items}
        isLoading={q.isLoading}
        error={q.error}
        onRetry={() => q.refetch()}
        getRowId={(c) => c.id}
        empty={<EmptyState title="No calls yet" hint="Calls this user made or took as a host show here." />}
      />
      {d && d.items.length > 0 && (
        <Pagination
          page={d.pagination.page}
          pages={d.pagination.total_pages}
          total={d.pagination.total}
          limit={limit}
          onPage={setPage}
          onLimit={(l) => {
            setLimit(l);
            setPage(1);
          }}
        />
      )}
    </>
  );
}

export function UserTransactionsTab({ userId }: { userId: string }) {
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const q = useQuery({
    queryKey: ['users', 'detail', userId, 'transactions', page, limit],
    queryFn: ({ signal }) => getUserTransactions(userId, { page, limit }, signal),
    placeholderData: keepPreviousData,
  });
  const d = q.data?.data;
  return (
    <>
      <DataTable
        caption="Wallet transactions"
        columns={txColumns}
        data={d?.items}
        isLoading={q.isLoading}
        error={q.error}
        onRetry={() => q.refetch()}
        getRowId={(t) => t.id}
        empty={<EmptyState title="No transactions yet" hint="Coin purchases and call charges show here." />}
      />
      {d && d.items.length > 0 && (
        <Pagination
          page={d.pagination.page}
          pages={d.pagination.total_pages}
          total={d.pagination.total}
          limit={limit}
          onPage={setPage}
          onLimit={(l) => {
            setLimit(l);
            setPage(1);
          }}
        />
      )}
    </>
  );
}

export function UserReportsTab({ userId, count }: { userId: string; count: number }) {
  const canView = useCan('reports.view');
  return (
    <EmptyState
      title={`${formatNumber(count)} ${count === 1 ? 'report' : 'reports'} against this user`}
      hint={
        features.reports && canView
          ? 'Open Reports filtered to this user.'
          : 'Report moderation is switched off in this panel until the backend accepts admin-panel tokens for it.'
      }
      action={
        features.reports && canView ? (
          <Button asChild size="sm">
            <Link to={`/reports?reported_user_id=${userId}`}>
              Open reports <ArrowRight />
            </Link>
          </Button>
        ) : undefined
      }
    />
  );
}
