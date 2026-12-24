import { Link, useNavigate } from 'react-router-dom';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { CAMPAIGN_STATUSES, CAMPAIGN_TYPES, createCampaign, listCampaigns, type CampaignListItem, type CampaignStatus, type CampaignType } from '@/api/campaigns';
import { useCan } from '@/auth/AuthProvider';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DataTable } from '@/components/common/DataTable';
import { RelativeTime } from '@/components/common/DateTime';
import { Coins } from '@/components/common/Money';
import { PageHeader } from '@/components/common/PageHeader';
import { PAGE_SIZES, Pagination } from '@/components/common/Pagination';
import { EmptyState } from '@/components/common/States';
import { formatNumber } from '@/lib/format';
import { int, oneOf, str, useUrlState } from '@/lib/urlState';
import { CampaignForm } from './CampaignForm';
import { CampaignStatusPill, STATUS_LABELS, TYPE_LABELS } from './labels';

const ALL = '__all';
const urlSchema = {
  page: int(1, { min: 1 }),
  limit: int(25, { allowed: PAGE_SIZES }),
  status: oneOf(CAMPAIGN_STATUSES),
  type: oneOf(CAMPAIGN_TYPES),
  search: str,
};

const columns: ColumnDef<CampaignListItem, unknown>[] = [
  {
    id: 'name',
    header: 'Campaign',
    meta: { primary: true },
    cell: ({ row }) => (
      <div className="min-w-0">
        <p className="font-bold">{row.original.name}</p>
        <p className="truncate text-xs text-soft">
          <span className="font-mono">{row.original.referral_code ?? '—'}</span> · {TYPE_LABELS[row.original.campaign_type]}
        </p>
      </div>
    ),
  },
  {
    id: 'status',
    header: 'Status',
    cell: ({ row }) => (
      <div className="space-y-1">
        <CampaignStatusPill status={row.original.status} />
        {row.original.status === 'active' && !row.original.accepting_referrals && <p className="text-xs text-marigold">Outside its dates</p>}
      </div>
    ),
  },
  {
    id: 'rewards',
    header: 'Rewards',
    meta: { hideOnMobile: true },
    cell: ({ row }) => (
      <span className="text-xs">
        <Coins value={row.original.referrer_reward_coins} /> / <Coins value={row.original.friend_reward_coins} />
      </span>
    ),
  },
  { id: 'clicks', header: 'Clicks', meta: { className: 'text-right', hideOnMobile: true }, cell: ({ row }) => <span className="tabular">{formatNumber(row.original.clicks)}</span> },
  { id: 'regs', header: 'Sign-ups', meta: { className: 'text-right' }, cell: ({ row }) => <span className="tabular">{formatNumber(row.original.registrations)}</span> },
  {
    id: 'qualified',
    header: 'Qualified',
    meta: { className: 'text-right', hideOnMobile: true },
    cell: ({ row }) => (
      <span className="tabular">
        {formatNumber(row.original.qualified_referrals)}
        {row.original.pending_reviews > 0 && <span className="ml-1 text-xs text-marigold">({row.original.pending_reviews} to review)</span>}
      </span>
    ),
  },
  { id: 'coins', header: 'Coins paid', meta: { className: 'text-right', hideOnMobile: true }, cell: ({ row }) => <Coins value={row.original.reward_coins_distributed} /> },
  { id: 'created', header: 'Created', meta: { hideOnMobile: true }, cell: ({ row }) => <RelativeTime value={row.original.created_at} /> },
];

export function CampaignsPage() {
  const [f, set] = useUrlState(urlSchema);
  const navigate = useNavigate();
  const canManage = useCan('marketing.manage');
  const query = { page: f.page, limit: f.limit, status: f.status, campaign_type: f.type, search: f.search };
  const q = useQuery({ queryKey: ['campaigns', 'list', query], queryFn: ({ signal }) => listCampaigns(query, signal), placeholderData: keepPreviousData });
  const d = q.data;

  return (
    <>
      <PageHeader
        title="Marketing campaigns"
        description="QR codes, influencers and other campaigns, each with its own code, rewards and results. Friends' referrals are separate."
        actions={
          canManage ? (
            <Button asChild variant="primary">
              <Link to="/campaigns/new">
                <Plus /> New campaign
              </Link>
            </Button>
          ) : undefined
        }
      />
      <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_180px_180px]">
        <div className="space-y-1.5">
          <Label htmlFor="cmp-search">Search</Label>
          <Input
            id="cmp-search"
            type="search"
            defaultValue={f.search ?? ''}
            key={f.search ?? ''}
            maxLength={120}
            placeholder="Name, slug or code"
            onBlur={(e) => set({ search: e.target.value.trim() || undefined })}
            onKeyDown={(e) => e.key === 'Enter' && set({ search: e.currentTarget.value.trim() || undefined })}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cmp-status">Status</Label>
          <Select value={f.status ?? ALL} onValueChange={(v) => set({ status: v === ALL ? undefined : (v as CampaignStatus) })}>
            <SelectTrigger id="cmp-status" aria-label="Status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Not archived</SelectItem>
              {CAMPAIGN_STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {STATUS_LABELS[s].label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cmp-type-filter">Type</Label>
          <Select value={f.type ?? ALL} onValueChange={(v) => set({ type: v === ALL ? undefined : (v as CampaignType) })}>
            <SelectTrigger id="cmp-type-filter" aria-label="Type">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Any type</SelectItem>
              {CAMPAIGN_TYPES.map((t) => (
                <SelectItem key={t} value={t}>
                  {TYPE_LABELS[t]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <Card>
        <DataTable
          caption="Marketing campaigns"
          columns={columns}
          data={d?.items}
          isLoading={q.isLoading}
          error={q.error}
          onRetry={() => q.refetch()}
          getRowId={(c) => c.id}
          onRowClick={(c) => navigate(`/campaigns/${c.id}`)}
          rowLabel={(c) => `Open campaign ${c.name}`}
          empty={
            <EmptyState
              title="No campaigns"
              hint={f.search || f.status || f.type ? 'Nothing matches these filters.' : 'Create one to get a code, links and QR codes to print.'}
            />
          }
        />
        {d && d.items.length > 0 && (
          <Pagination page={d.page} pages={Math.max(1, Math.ceil(d.total / d.limit))} total={d.total} limit={f.limit} onPage={(p) => set({ page: p })} onLimit={(l) => set({ limit: l })} />
        )}
      </Card>
      <p className="mt-6 text-xs text-mute">
        Rewards show referrer coins / new-user coins. A new campaign starts as a draft; nothing is accepted until it's activated. Every change is recorded in the
        audit log.
      </p>
    </>
  );
}

export function CampaignNewPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  return (
    <>
      <PageHeader title="New campaign" description="Saved as a draft. Check the links and QR code, then activate it from the campaign page." />
      <CampaignForm
        submitLabel="Create draft"
        onSubmit={async (body) => {
          const created = await createCampaign(body as Parameters<typeof createCampaign>[0]);
          qc.setQueryData(['campaigns', 'detail', created.id], created);
          void qc.invalidateQueries({ queryKey: ['campaigns', 'list'] });
          toast.success(`Draft created with code ${created.referral_code}.`);
          navigate(`/campaigns/${created.id}`);
        }}
      />
    </>
  );
}
