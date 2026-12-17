import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Download, Search, X } from 'lucide-react';
import { toast } from 'sonner';
import { exportUsers, listUsers, type UserListItem } from '@/api/users';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DataTable } from '@/components/common/DataTable';
import { Pagination } from '@/components/common/Pagination';
import { PageHeader } from '@/components/common/PageHeader';
import { RelativeTime } from '@/components/common/DateTime';
import { UserStatusPill } from '@/components/common/Pill';
import { EmptyState } from '@/components/common/States';
import { LANGUAGES, languageLabel } from '@/lib/language';
import { istDateString, humanize } from '@/lib/format';
import { toastError } from '@/lib/forms';
import { useDebounce } from '@/lib/useDebounce';
import { useUrlState } from '@/lib/urlState';
import { cn, initials } from '@/lib/utils';
import { USER_STATUSES, usersUrlSchema } from './usersUrl';

const ALL = 'all';

export function UserNameCell({ user }: { user: Pick<UserListItem, 'name' | 'status' | 'email'> }) {
  const deleted = user.status === 'deleted';
  return (
    <span className="flex min-w-0 items-center gap-3">
      <span aria-hidden className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-line font-display font-bold text-cream">
        {initials(user.name ?? user.email)}
      </span>
      <span className={cn('truncate font-bold', deleted && 'text-mute line-through')}>{user.name || 'No name'}</span>
    </span>
  );
}

const columns: ColumnDef<UserListItem, unknown>[] = [
  { id: 'name', header: 'Name', meta: { sortKey: 'name', primary: true }, cell: ({ row }) => <UserNameCell user={row.original} /> },
  { id: 'email', header: 'Email', meta: { sortKey: 'email' }, cell: ({ row }) => <span className="break-all text-soft">{row.original.email}</span> },
  { id: 'phone', header: 'Phone', cell: ({ row }) => row.original.phone ?? <span className="text-mute">—</span> },
  { id: 'status', header: 'Status', cell: ({ row }) => <UserStatusPill status={row.original.status} /> },
  { id: 'language', header: 'Language', cell: ({ row }) => languageLabel(row.original.preferred_language) },
  { id: 'created_at', header: 'Signed up', meta: { sortKey: 'created_at' }, cell: ({ row }) => <RelativeTime value={row.original.created_at} /> },
  {
    id: 'wallet',
    header: 'Wallet',
    meta: { label: 'Has coins' },
    cell: ({ row }) => (row.original.has_wallet_balance ? <span className="font-bold text-marigold">Yes</span> : <span className="text-mute">No</span>),
  },
];

function FilterSelect({ label, value, onChange, options }: { label: string; value: string | undefined; onChange: (v: string | undefined) => void; options: { value: string; label: string }[] }) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <Select value={value ?? ALL} onValueChange={(v) => onChange(v === ALL ? undefined : v)}>
        <SelectTrigger aria-label={label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>Any</SelectItem>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function UsersListPage() {
  const navigate = useNavigate();
  const [f, set, reset] = useUrlState(usersUrlSchema);
  const [searchText, setSearchText] = useState(f.search ?? '');
  const debounced = useDebounce(searchText.trim(), 300);
  const [exporting, setExporting] = useState(false);

  // Keep the box in step with the URL (back/forward, links from Overview).
  useEffect(() => {
    setSearchText((cur) => ((f.search ?? '') === cur.trim() ? cur : (f.search ?? '')));
  }, [f.search]);
  useEffect(() => {
    if ((debounced || undefined) !== f.search) set({ search: debounced || undefined }, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);

  const filters = useMemo(
    () => ({
      search: f.search,
      status: f.status,
      signup_from: f.signup_from,
      signup_to: f.signup_to,
      language: f.language,
      has_wallet_balance: f.has_wallet_balance,
      sort_by: f.sort_by,
      sort_order: f.sort_order,
    }),
    [f.search, f.status, f.signup_from, f.signup_to, f.language, f.has_wallet_balance, f.sort_by, f.sort_order],
  );
  const dateError = f.signup_from && f.signup_to && f.signup_from > f.signup_to ? 'The start date is after the end date.' : null;

  const q = useQuery({
    queryKey: ['users', 'list', filters, f.page, f.limit],
    queryFn: ({ signal }) => listUsers({ ...filters, page: f.page, limit: f.limit }, signal),
    placeholderData: keepPreviousData,
    enabled: !dateError,
  });
  const data = q.data?.data;
  const hasFilters = Boolean(f.search || f.status || f.signup_from || f.signup_to || f.language || f.has_wallet_balance !== undefined);

  const onExport = async () => {
    setExporting(true);
    try {
      const blob = await exportUsers(filters);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `emotalker-users-${istDateString()}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast.success('Export downloaded.');
    } catch (e) {
      toastError(e, 'Export failed');
    } finally {
      setExporting(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Users"
        description="App users who buy coins and call hosts."
        actions={
          <Button onClick={onExport} loading={exporting} disabled={!!dateError}>
            <Download /> Export CSV
          </Button>
        }
      />

      <Card className="mb-4 p-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-mute" aria-hidden />
          <Input
            type="search"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Name, email, phone or exact user ID"
            aria-label="Search users"
            className="pl-10"
          />
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <FilterSelect label="Status" value={f.status} onChange={(v) => set({ status: v as typeof f.status })} options={USER_STATUSES.map((s) => ({ value: s, label: humanize(s) }))} />
          <FilterSelect label="Language" value={f.language} onChange={(v) => set({ language: v as typeof f.language })} options={LANGUAGES.map((l) => ({ value: l.code, label: l.label }))} />
          <FilterSelect
            label="Wallet"
            value={f.has_wallet_balance === undefined ? undefined : String(f.has_wallet_balance)}
            onChange={(v) => set({ has_wallet_balance: v === undefined ? undefined : v === 'true' })}
            options={[
              { value: 'true', label: 'Has coins' },
              { value: 'false', label: 'No coins' },
            ]}
          />
          <div className="space-y-1.5">
            <Label htmlFor="signup_from">Signed up from (UTC)</Label>
            <Input id="signup_from" type="date" value={f.signup_from ?? ''} onChange={(e) => set({ signup_from: e.target.value || undefined })} aria-invalid={!!dateError || undefined} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="signup_to">Signed up to (UTC)</Label>
            <Input id="signup_to" type="date" value={f.signup_to ?? ''} onChange={(e) => set({ signup_to: e.target.value || undefined })} aria-invalid={!!dateError || undefined} />
          </div>
        </div>
        {dateError && (
          <p role="alert" className="mt-2 text-xs font-semibold text-[#FFB3C1]">
            {dateError}
          </p>
        )}
        {hasFilters && (
          <Button
            variant="subtle"
            size="sm"
            className="mt-3"
            onClick={() => {
              setSearchText('');
              reset();
            }}
          >
            <X /> Clear filters
          </Button>
        )}
      </Card>

      <Card aria-busy={q.isFetching || undefined}>
        <DataTable
          caption="Users"
          columns={columns}
          data={data?.items}
          isLoading={q.isLoading}
          error={q.error}
          onRetry={() => q.refetch()}
          getRowId={(u) => u.id}
          onRowClick={(u) => navigate(`/users/${u.id}`)}
          rowLabel={(u) => `Open ${u.name || u.email}`}
          sort={{ key: f.sort_by, order: f.sort_order }}
          onSort={(key) =>
            set({
              sort_by: key as typeof f.sort_by,
              sort_order: f.sort_by === key && f.sort_order === 'desc' ? 'asc' : 'desc',
            })
          }
          empty={<EmptyState title="No users match" hint={hasFilters ? 'Try fewer filters or a shorter search.' : 'No one has signed up yet.'} />}
        />
        {data && data.items.length > 0 && (
          <Pagination
            page={data.pagination.page}
            pages={data.pagination.total_pages}
            total={data.pagination.total}
            limit={f.limit}
            onPage={(page) => set({ page })}
            onLimit={(limit) => set({ limit })}
          />
        )}
      </Card>
    </>
  );
}
