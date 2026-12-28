import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { listCampaignEvents, listCampaignReferrals, type Campaign } from '@/api/campaigns';
import { clickSourceLabel, DEVICE_LABELS, placeLabel } from './clickContext';
import { REFERRAL_STATUSES, type Referral, type ReferralStatus } from '@/api/referrals';
import { Card } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DataTable } from '@/components/common/DataTable';
import { ExactTime, RelativeTime } from '@/components/common/DateTime';
import { Coins } from '@/components/common/Money';
import { Pagination } from '@/components/common/Pagination';
import { EmptyState } from '@/components/common/States';
import { humanize } from '@/lib/format';
import { flagReasonLabel, ReferralSheet, ReferralStatusPill, referralStatusLabel, sourceLabel } from '@/pages/referrals/ReferralSheet';
import { EVENT_LABELS } from './labels';

const ALL = '__all';
const HELD = '__held';

const columns: ColumnDef<Referral, unknown>[] = [
  {
    id: 'user',
    header: 'New user',
    meta: { primary: true },
    cell: ({ row }) => (
      <div className="min-w-0">
        <p className="font-bold">{row.original.referred.name || 'No name'}</p>
        <p className="truncate text-xs text-soft">
          {row.original.referred.email} · {sourceLabel(row.original.attribution_source)}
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
    id: 'offer',
    header: 'Fixed at sign-up',
    meta: { hideOnMobile: true },
    cell: ({ row }) => (
      <span className="text-xs">
        <Coins value={row.original.snapshot_referrer_coins ?? 0} /> / <Coins value={row.original.snapshot_friend_coins ?? 0} />
      </span>
    ),
  },
  {
    id: 'paid',
    header: 'Coins paid',
    meta: { className: 'text-right' },
    cell: ({ row }) => {
      const total = row.original.referrer_coins + row.original.referred_coins;
      return total ? <Coins value={total} /> : <span className="text-mute">—</span>;
    },
  },
  { id: 'created', header: 'Joined', cell: ({ row }) => <RelativeTime value={row.original.created_at} /> },
];

export function CampaignReferralsTab({ campaign }: { campaign: Campaign }) {
  const [filter, setFilter] = useState<string>(ALL);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [open, setOpen] = useState<string | null>(null);
  const query = {
    page,
    limit,
    status: filter === HELD ? ('qualified' as ReferralStatus) : filter === ALL ? undefined : (filter as ReferralStatus),
    flagged: filter === HELD ? true : undefined,
  };
  const q = useQuery({
    queryKey: ['referrals', 'campaign', campaign.id, query],
    queryFn: ({ signal }) => listCampaignReferrals(campaign.id, query, signal),
    placeholderData: keepPreviousData,
  });
  const d = q.data;
  return (
    <div className="space-y-4">
      <div className="w-56 space-y-1.5">
        <Label htmlFor="cmp-ref-status">Show</Label>
        <Select
          value={filter}
          onValueChange={(v) => {
            setFilter(v);
            setPage(1);
          }}
        >
          <SelectTrigger id="cmp-ref-status" aria-label="Show">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All referrals</SelectItem>
            <SelectItem value={HELD}>Held for review</SelectItem>
            {REFERRAL_STATUSES.map((s) => (
              <SelectItem key={s} value={s}>
                {referralStatusLabel(s)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <Card>
        <DataTable
          caption={`Referrals from ${campaign.name}`}
          columns={columns}
          data={d?.items}
          isLoading={q.isLoading}
          error={q.error}
          onRetry={() => q.refetch()}
          getRowId={(r) => r.id}
          onRowClick={(r) => setOpen(r.id)}
          rowLabel={(r) => `Open referral of ${r.referred.name || r.referred.email || 'a user'}`}
          empty={<EmptyState title="No referrals" hint={filter === ALL ? 'Nobody has joined through this campaign yet.' : 'Nothing matches this filter.'} />}
        />
        {d && d.items.length > 0 && (
          <Pagination page={d.page} pages={Math.max(1, Math.ceil(d.total / d.limit))} total={d.total} limit={limit} onPage={setPage} onLimit={(l) => { setLimit(l); setPage(1); }} />
        )}
      </Card>
      <p className="text-xs text-mute">“Fixed at sign-up” shows reward account / new-user coins. Approve or reject held referrals from their details.</p>
      {open && <ReferralSheet referralId={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

export function CampaignActivityTab({ campaign }: { campaign: Campaign }) {
  const [type, setType] = useState<string>(ALL);
  const [page, setPage] = useState(1);
  const query = { page, limit: 50, event_type: type === ALL ? undefined : type };
  const q = useQuery({
    queryKey: ['campaigns', 'events', campaign.id, query],
    queryFn: ({ signal }) => listCampaignEvents(campaign.id, query, signal),
    placeholderData: keepPreviousData,
  });
  const d = q.data;
  const batches = new Map(campaign.batches.map((b) => [b.id, b.name]));
  return (
    <div className="space-y-4">
      <div className="w-56 space-y-1.5">
        <Label htmlFor="cmp-event-type">Event</Label>
        <Select
          value={type}
          onValueChange={(v) => {
            setType(v);
            setPage(1);
          }}
        >
          <SelectTrigger id="cmp-event-type" aria-label="Event">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Everything</SelectItem>
            {Object.entries(EVENT_LABELS).map(([k, v]) => (
              <SelectItem key={k} value={k}>
                {v}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <Card>
        {q.isLoading ? (
          <p className="p-6 text-sm text-soft">Loading…</p>
        ) : !d || d.items.length === 0 ? (
          <EmptyState title="No activity yet" hint="Clicks, first opens and sign-ups show up here as they happen." />
        ) : (
          <ul className="divide-y divide-line/50">
            {d.items.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                <div>
                  <p className="font-bold">{EVENT_LABELS[e.event_type] ?? humanize(e.event_type)}</p>
                  <p className="text-xs text-soft">
                    {[e.batch_id ? batches.get(e.batch_id) : null, e.utm_source, e.utm_medium, e.utm_content].filter(Boolean).join(' · ') || 'No tags'}
                  </p>
                  {e.event_type === 'link_opened' && (e.click_source || e.device || e.country) && (
                    <p className="text-xs text-soft">
                      {[
                        clickSourceLabel(e.click_source, e.referrer_host),
                        e.device ? (DEVICE_LABELS[e.device] ?? e.device) : null,
                        placeLabel(e.city, e.region, e.country),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  )}
                </div>
                <ExactTime value={e.created_at} />
              </li>
            ))}
          </ul>
        )}
        {d && d.items.length > 0 && (
          <Pagination page={d.page} pages={Math.max(1, Math.ceil(d.total / d.limit))} total={d.total} limit={50} onPage={setPage} onLimit={() => undefined} />
        )}
      </Card>
    </div>
  );
}
