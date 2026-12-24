import { useState } from 'react';
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Download } from 'lucide-react';
import { toast } from 'sonner';
import {
  exportReferralsCsv,
  listReferrals,
  REFERRAL_SOURCES,
  REFERRAL_STATUSES,
  type Referral,
  type ReferralListQuery,
  type ReferralSort,
} from '@/api/referrals';
import { Link } from 'react-router-dom';
import { Can } from '@/auth/Can';
import { useCan } from '@/auth/AuthProvider';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { DataTable } from '@/components/common/DataTable';
import { RelativeTime } from '@/components/common/DateTime';
import { Coins } from '@/components/common/Money';
import { PageHeader } from '@/components/common/PageHeader';
import { PAGE_SIZES, Pagination } from '@/components/common/Pagination';
import { EmptyState } from '@/components/common/States';
import { toastError } from '@/lib/forms';
import { formatNumber } from '@/lib/format';
import { int, oneOf, oneOfDefault, str, useUrlState } from '@/lib/urlState';
import { flagReasonLabel, ReferralSheet, ReferralStatusPill, referralStatusLabel, sourceLabel } from './ReferralSheet';
import { ReferralOverview } from './ReferralOverview';
import { ReferralSettingsForm } from './ReferralSettingsForm';

const TABS = ['review', 'all', 'overview', 'settings'] as const;
type Tab = (typeof TABS)[number];
const FLAGS = ['flagged', 'clean'] as const;
const SORTS: { value: ReferralSort; label: string }[] = [
  { value: 'created_at', label: 'Newest referred' },
  { value: 'qualified_at', label: 'Newest qualified' },
  { value: 'rewarded_at', label: 'Newest rewarded' },
];
const ALL = '__all';

const urlSchema = {
  tab: oneOfDefault(TABS, 'review'),
  page: int(1, { min: 1 }),
  limit: int(25, { allowed: PAGE_SIZES }),
  status: oneOf(REFERRAL_STATUSES),
  flag: oneOf(FLAGS),
  source: oneOf(REFERRAL_SOURCES),
  search: str,
  sort: oneOfDefault(SORTS.map((s) => s.value), 'created_at'),
};

/** Held for review = qualified and flagged; the only referrals an admin can approve. */
const HELD = { status: 'qualified', flagged: true } as const;

const columns: ColumnDef<Referral, unknown>[] = [
  {
    id: 'people',
    header: 'Referrer → friend',
    meta: { primary: true },
    cell: ({ row }) => (
      <div className="min-w-0">
        <p className="font-bold">
          {row.original.kind === 'campaign' ? (
            <span className="text-lilac">{row.original.campaign_name || 'Campaign'}</span>
          ) : (
            row.original.referrer?.name || 'No name'
          )}{' '}
          <span className="text-mute">→</span> {row.original.referred.name || 'No name'}
        </p>
        <p className="truncate text-xs text-soft">
          <span className="font-mono">{row.original.referral_code}</span> · {sourceLabel(row.original.attribution_source)}
        </p>
      </div>
    ),
  },
  { id: 'status', header: 'Status', cell: ({ row }) => <ReferralStatusPill referral={row.original} /> },
  {
    id: 'flags',
    header: 'Fraud signals',
    meta: { hideOnMobile: true },
    cell: ({ row }) =>
      row.original.flag_reasons.length ? (
        <span className="text-xs text-marigold">{row.original.flag_reasons.map(flagReasonLabel).join(', ')}</span>
      ) : (
        <span className="text-mute">—</span>
      ),
  },
  {
    id: 'coins',
    header: 'Coins paid',
    meta: { className: 'text-right' },
    cell: ({ row }) => {
      const total = row.original.referrer_coins + row.original.referred_coins;
      return total ? <Coins value={total} /> : <span className="text-mute">—</span>;
    },
  },
  { id: 'created', header: 'Referred', cell: ({ row }) => <RelativeTime value={row.original.created_at} /> },
];

function useListQuery(tab: Tab): ReferralListQuery {
  const [f] = useUrlState(urlSchema);
  const common = { page: f.page, limit: f.limit, sort_by: f.sort, sort_order: 'desc' as const, search: f.search };
  if (tab === 'review') return { ...common, ...HELD };
  return { ...common, kind: 'organic', status: f.status, flagged: f.flag === undefined ? undefined : f.flag === 'flagged', source: f.source };
}

function ReferralTable({ tab, onOpen }: { tab: Tab; onOpen: (r: Referral) => void }) {
  const [f, set] = useUrlState(urlSchema);
  const query = useListQuery(tab);
  const q = useQuery({ queryKey: ['referrals', 'list', query], queryFn: ({ signal }) => listReferrals(query, signal), placeholderData: keepPreviousData });
  const d = q.data;
  return (
    <Card>
      <DataTable
        caption={tab === 'review' ? 'Referrals held for review' : 'Organic referrals'}
        columns={columns}
        data={d?.items}
        isLoading={q.isLoading}
        error={q.error}
        onRetry={() => q.refetch()}
        getRowId={(r) => r.id}
        onRowClick={onOpen}
        rowLabel={(r) =>
          `Open referral of ${r.referred.name || r.referred.email || 'a friend'} by ${
            r.kind === 'campaign' ? r.campaign_name || 'a campaign' : r.referrer?.name || r.referrer?.email || 'a user'
          }`
        }
        empty={
          tab === 'review' ? (
            <EmptyState title="Nothing to review" hint="Referrals that qualify but trip a fraud check wait here for an approve or reject." />
          ) : (
            <EmptyState title="No referrals" hint={f.search || f.status || f.flag || f.source ? 'Nothing matches these filters.' : 'Nobody has referred anyone yet.'} />
          )
        }
      />
      {d && d.items.length > 0 && (
        <Pagination page={d.page} pages={Math.max(1, Math.ceil(d.total / d.limit))} total={d.total} limit={f.limit} onPage={(p) => set({ page: p })} onLimit={(l) => set({ limit: l })} />
      )}
    </Card>
  );
}

function Search() {
  const [f, set] = useUrlState(urlSchema);
  return (
    <div className="space-y-1.5">
      <Label htmlFor="ref-search">Search</Label>
      <Input
        id="ref-search"
        type="search"
        defaultValue={f.search ?? ''}
        key={f.search ?? ''}
        maxLength={200}
        placeholder="Code, name, email or ID"
        onBlur={(e) => set({ search: e.target.value.trim() || undefined })}
        onKeyDown={(e) => e.key === 'Enter' && set({ search: e.currentTarget.value.trim() || undefined })}
      />
    </div>
  );
}

function Filters() {
  const [f, set] = useUrlState(urlSchema);
  return (
    <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_180px_160px_180px_180px]">
      <Search />
      <div className="space-y-1.5">
        <Label htmlFor="ref-status">Status</Label>
        <Select value={f.status ?? ALL} onValueChange={(v) => set({ status: v === ALL ? undefined : (v as Referral['status']) })}>
          <SelectTrigger id="ref-status" aria-label="Status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Any status</SelectItem>
            {REFERRAL_STATUSES.map((s) => (
              <SelectItem key={s} value={s}>
                {referralStatusLabel(s)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="ref-flag">Fraud signals</Label>
        <Select value={f.flag ?? ALL} onValueChange={(v) => set({ flag: v === ALL ? undefined : (v as (typeof FLAGS)[number]) })}>
          <SelectTrigger id="ref-flag" aria-label="Fraud signals">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Any</SelectItem>
            <SelectItem value="flagged">Flagged</SelectItem>
            <SelectItem value="clean">Clean</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="ref-source">Came from</Label>
        <Select value={f.source ?? ALL} onValueChange={(v) => set({ source: v === ALL ? undefined : (v as (typeof REFERRAL_SOURCES)[number]) })}>
          <SelectTrigger id="ref-source" aria-label="Came from">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Anywhere</SelectItem>
            {REFERRAL_SOURCES.map((s) => (
              <SelectItem key={s} value={s}>
                {sourceLabel(s)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="ref-sort">Sort by</Label>
        <Select value={f.sort} onValueChange={(v) => set({ sort: v as ReferralSort })}>
          <SelectTrigger id="ref-sort" aria-label="Sort by">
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
  );
}

function ExportButton({ tab }: { tab: Tab }) {
  const { page: _p, limit: _l, ...query } = useListQuery(tab);
  const run = useMutation({
    mutationFn: () => exportReferralsCsv(query),
    onSuccess: (blob) => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `emotalker-referrals-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast.success('Export downloaded. It’s recorded in the audit log.');
    },
    onError: (e) => toastError(e, 'Export failed'),
  });
  return (
    <Button onClick={() => run.mutate()} loading={run.isPending}>
      <Download /> Export CSV
    </Button>
  );
}

export function ReferralsPage() {
  const [f, set] = useUrlState(urlSchema);
  const canManage = useCan('referrals.manage');
  const [open, setOpen] = useState<string | null>(null);
  const heldQuery = { ...HELD, page: 1, limit: 1 };
  const held = useQuery({ queryKey: ['referrals', 'list', heldQuery], queryFn: ({ signal }) => listReferrals(heldQuery, signal) });
  const heldCount = held.data?.total;
  const listTab = f.tab === 'review' || f.tab === 'all';

  return (
    <>
      <PageHeader
        title="Referrals"
        description={
          canManage
            ? 'Who referred whom, the coins they earned, and the program’s rules. Review referrals the fraud checks held back.'
            : 'Who referred whom and the coins they earned. Your role can view but not approve or change settings.'
        }
        actions={listTab ? <ExportButton tab={f.tab} /> : undefined}
      />
      <Tabs
        value={f.tab}
        onValueChange={(v) => set({ tab: v === 'review' ? undefined : (v as Tab), status: undefined, flag: undefined, source: undefined, search: undefined, page: undefined })}
      >
        <TabsList>
          <TabsTrigger value="review">
            To review
            {!!heldCount && <span className="ml-1.5 rounded-pill bg-marigold/20 px-1.5 text-xs font-bold text-marigold">{formatNumber(heldCount)}</span>}
          </TabsTrigger>
          <TabsTrigger value="all">Organic referrals</TabsTrigger>
          <TabsTrigger value="overview">Referral overview</TabsTrigger>
          <TabsTrigger value="settings">Referral settings</TabsTrigger>
        </TabsList>
        <TabsContent value="review">
          <div className="mb-4 max-w-md">
            <Search />
          </div>
          <ReferralTable tab="review" onOpen={(r) => setOpen(r.id)} />
        </TabsContent>
        <TabsContent value="all">
          <Can permission="marketing.read">
            <p className="mb-3 text-sm text-soft">
              Friends' referrals only. Referrals from QR codes, influencers and other campaigns are under{' '}
              <Link to="/campaigns" className="font-bold text-rose hover:underline">
                Marketing campaigns
              </Link>
              .
            </p>
          </Can>
          <Filters />
          <ReferralTable tab="all" onOpen={(r) => setOpen(r.id)} />
        </TabsContent>
        <TabsContent value="overview">
          <ReferralOverview onReview={() => set({ tab: undefined })} />
        </TabsContent>
        <TabsContent value="settings">
          <ReferralSettingsForm />
        </TabsContent>
      </Tabs>
      {open && <ReferralSheet referralId={open} onClose={() => setOpen(null)} />}
      <p className="mt-6 text-xs text-mute">
        How it works: a friend signs up with a referral code or link, then qualifies by doing what Referral settings asks. To review also lists held referrals from
        marketing campaigns, which have their own rewards and rules (see Marketing campaigns). Clean referrals are rewarded automatically; ones
        that trip a fraud check wait in To review. Approving credits both people’s coins once; rejecting means nobody is paid. Every approval, rejection, settings
        change and export is recorded in the audit log.
      </p>
    </>
  );
}
