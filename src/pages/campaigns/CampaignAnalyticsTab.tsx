import { useState, type ReactNode } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Download, Info } from 'lucide-react';
import { toast } from 'sonner';
import { exportCampaignCsv, getCampaignAnalytics, type AnalyticsGroup, type Campaign, type CampaignAnalytics } from '@/api/campaigns';
import { CLICK_GROUPS, clickRowLabel } from './clickContext';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Coins, Rupees } from '@/components/common/Money';
import { EmptyState, ErrorState } from '@/components/common/States';
import { toastError } from '@/lib/forms';
import { formatNumber, formatPercent } from '@/lib/format';
import { CHART_COLORS } from '@/pages/offers/OffersAnalytics';

const PERIODS = [
  { value: 'all', label: 'Since the start', days: null },
  { value: '7', label: 'Last 7 days', days: 7 },
  { value: '30', label: 'Last 30 days', days: 30 },
  { value: '90', label: 'Last 90 days', days: 90 },
] as const;

const GROUPS: { value: AnalyticsGroup | 'none'; label: string }[] = [
  { value: 'none', label: 'No breakdown' },
  { value: 'batch', label: 'By batch' },
  { value: 'utm_source', label: 'By utm_source' },
  { value: 'utm_medium', label: 'By utm_medium' },
  { value: 'utm_content', label: 'By utm_content' },
  { value: 'click_source', label: 'Clicks by source' },
  { value: 'country', label: 'Clicks by country' },
  { value: 'city', label: 'Clicks by city' },
  { value: 'device', label: 'Clicks by device' },
];

const GROUP_HEADINGS: Partial<Record<AnalyticsGroup, string>> = {
  batch: 'Batch',
  click_source: 'Source',
  country: 'Country',
  city: 'City',
  device: 'Device',
};

function ClickBreakdown({ rows, group }: { rows: NonNullable<CampaignAnalytics['breakdown']>; group: AnalyticsGroup }) {
  const total = rows.reduce((sum, r) => sum + r.link_clicks, 0);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <caption className="sr-only">Link clicks {GROUPS.find((g) => g.value === group)?.label.toLowerCase()}</caption>
        <thead>
          <tr className="text-left text-xs uppercase tracking-wide text-mute">
            <th className="py-2 pr-4">{GROUP_HEADINGS[group] ?? group}</th>
            <th className="py-2 pr-4 text-right">Clicks</th>
            <th className="py-2 pr-4 text-right">Share</th>
            <th className="py-2 text-right">Unique visitors (est.)</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key ?? 'none'} className="border-t border-line/50">
              <td className={`py-2 pr-4 font-bold ${r.key === null ? 'text-soft' : ''}`}>{clickRowLabel(group, r.key, r.label)}</td>
              <td className="py-2 pr-4 text-right tabular">{formatNumber(r.link_clicks)}</td>
              <td className="py-2 pr-4 text-right tabular">{rate(r.link_clicks, total)}</td>
              <td className="py-2 text-right tabular">{formatNumber(r.unique_clicks_estimated)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-xs text-mute">
        Link clicks only: sign-ups can’t be tied to a click’s source or place. Location is approximate, from the visitor’s
        network. “Direct” covers QR scans, typed links and apps that hide where the link was opened. Clicks from before
        this was tracked show as Unknown.
      </p>
    </div>
  );
}

const FUNNEL_LABELS: Record<string, string> = {
  link_clicks: 'Link clicks',
  first_opens: 'App first opens',
  registrations: 'Sign-ups',
  first_purchases: 'Bought coins',
  paid_calls: 'Made a paid call',
  qualified_referrals: 'Qualified',
};

function Tile({ label, children, hint, estimated }: { label: string; children: ReactNode; hint?: ReactNode; estimated?: boolean }) {
  return (
    <Card className="p-4">
      <p className="text-xs font-bold uppercase tracking-wide text-mute">
        {label}
        {estimated && <span className="ml-1 rounded-pill bg-lilac/20 px-1.5 py-0.5 text-[10px] text-lilac">Estimated</span>}
      </p>
      <div className="mt-1.5 font-display text-2xl font-extrabold tabular">{children}</div>
      {hint && <div className="mt-1 text-xs text-soft">{hint}</div>}
    </Card>
  );
}

function rate(part: number, whole: number) {
  return whole ? formatPercent(part / whole) : '—';
}

function Breakdown({ rows, group }: { rows: NonNullable<CampaignAnalytics['breakdown']>; group: AnalyticsGroup }) {
  if (rows.length === 0) return <EmptyState title="Nothing to break down yet" />;
  if (CLICK_GROUPS.has(group)) return <ClickBreakdown rows={rows} group={group} />;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <caption className="sr-only">Results {GROUPS.find((g) => g.value === group)?.label.toLowerCase()}</caption>
        <thead>
          <tr className="text-left text-xs uppercase tracking-wide text-mute">
            <th className="py-2 pr-4">{GROUP_HEADINGS[group] ?? group}</th>
            <th className="py-2 pr-4 text-right">Clicks</th>
            <th className="py-2 pr-4 text-right">First opens</th>
            <th className="py-2 pr-4 text-right">Sign-ups</th>
            <th className="py-2 pr-4 text-right">Paying</th>
            <th className="py-2 pr-4 text-right">Qualified</th>
            <th className="py-2 text-right">Revenue</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key ?? 'none'} className="border-t border-line/50">
              <td className="py-2 pr-4 font-bold">{r.label}</td>
              <td className="py-2 pr-4 text-right tabular">{formatNumber(r.link_clicks)}</td>
              <td className="py-2 pr-4 text-right tabular">{formatNumber(r.first_opens)}</td>
              <td className="py-2 pr-4 text-right tabular">{formatNumber(r.registrations)}</td>
              <td className="py-2 pr-4 text-right tabular">{formatNumber(r.paying_users)}</td>
              <td className="py-2 pr-4 text-right tabular">{formatNumber(r.qualified_referrals)}</td>
              <td className="py-2 text-right">
                <Rupees value={r.gross_purchase_revenue} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function CampaignAnalyticsTab({ campaign }: { campaign: Campaign }) {
  const [period, setPeriod] = useState<(typeof PERIODS)[number]['value']>('all');
  const [group, setGroup] = useState<AnalyticsGroup | 'none'>(campaign.batches.length > 0 ? 'batch' : 'none');
  const [now] = useState(() => {
    const d = new Date();
    d.setSeconds(0, 0);
    return d;
  });
  const days = PERIODS.find((p) => p.value === period)?.days ?? null;
  const range = days ? { date_from: new Date(now.getTime() - days * 86_400_000).toISOString(), date_to: now.toISOString() } : {};
  const query = { ...range, group_by: group === 'none' ? undefined : group };
  const q = useQuery({ queryKey: ['campaigns', 'analytics', campaign.id, query], queryFn: ({ signal }) => getCampaignAnalytics(campaign.id, query, signal) });
  const a = q.data;

  const exportCsv = useMutation({
    mutationFn: () => exportCampaignCsv(campaign.id, range),
    onSuccess: (blob) => {
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `emotalker-campaign-${campaign.slug}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast.success('Export downloaded. It’s recorded in the audit log.');
    },
    onError: (e) => toastError(e, 'Export failed'),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap gap-3">
          <div className="w-48 space-y-1.5">
            <Label htmlFor="cmp-period">Period</Label>
            <Select value={period} onValueChange={(v) => setPeriod(v as typeof period)}>
              <SelectTrigger id="cmp-period" aria-label="Period">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PERIODS.map((p) => (
                  <SelectItem key={p.value} value={p.value}>
                    {p.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="w-48 space-y-1.5">
            <Label htmlFor="cmp-group">Breakdown</Label>
            <Select value={group} onValueChange={(v) => setGroup(v as typeof group)}>
              <SelectTrigger id="cmp-group" aria-label="Breakdown">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {GROUPS.map((g) => (
                  <SelectItem key={g.value} value={g.value}>
                    {g.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <Button onClick={() => exportCsv.mutate()} loading={exportCsv.isPending}>
          <Download /> Export sign-ups CSV
        </Button>
      </div>

      {q.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-24 rounded-card" />
          ))}
        </div>
      ) : q.error || !a ? (
        <Card>
          <ErrorState error={q.error} onRetry={() => q.refetch()} />
        </Card>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Tile label="Link clicks" hint={<>~{formatNumber(a.estimated.unique_clicks)} unique visitors (estimated)</>}>
              {formatNumber(a.observed.link_clicks)}
            </Tile>
            <Tile label="App first opens" hint={`${rate(a.observed.first_opens, a.observed.link_clicks)} of clicks`}>
              {formatNumber(a.observed.first_opens)}
            </Tile>
            <Tile label="Sign-ups" hint={`${formatNumber(a.observed.referrals_accepted)} became campaign referrals`}>
              {formatNumber(a.observed.registrations)}
            </Tile>
            <Tile label="Qualified" hint={a.observed.pending_reviews ? `${formatNumber(a.observed.pending_reviews)} waiting for review` : `${rate(a.observed.qualified_referrals, a.observed.registrations)} of sign-ups`}>
              {formatNumber(a.observed.qualified_referrals)}
            </Tile>
            <Tile label="Bought coins" hint={`${formatNumber(a.observed.purchases)} purchases`}>
              {formatNumber(a.observed.paying_users)}
            </Tile>
            <Tile label="Made a paid call" hint={`${formatNumber(a.observed.paid_calls)} paid calls`}>
              {formatNumber(a.observed.users_with_paid_call)}
            </Tile>
            <Tile
              label="Coins given"
              hint={
                <>
                  Reward account <Coins value={a.observed.referrer_coins_distributed} /> · New users <Coins value={a.observed.friend_coins_distributed} /> · Welcome bonus{' '}
                  <Coins value={a.observed.signup_bonus_coins_distributed} />
                </>
              }
            >
              <Coins value={a.observed.total_coins_distributed} />
            </Tile>
            <Tile label="Purchase revenue" hint={<>Expenses <Rupees value={a.observed.campaign_expenses} /></>}>
              <Rupees value={a.observed.gross_purchase_revenue} />
            </Tile>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <Tile label="Host payouts" estimated hint="Host earnings from paid calls by these users">
              <Rupees value={a.estimated.attributable_host_payouts} />
            </Tile>
            <Tile label="Net contribution" estimated hint="Revenue − host payouts − expenses. Coins aren't valued in rupees.">
              <Rupees value={a.estimated.net_contribution} />
            </Tile>
            <Tile label="ROI" estimated hint="Net contribution ÷ expenses">
              {a.estimated.roi == null ? '—' : formatPercent(Number(a.estimated.roi))}
            </Tile>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Funnel</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={a.funnel.map((s) => ({ ...s, label: FUNNEL_LABELS[s.step] ?? s.step }))} layout="vertical" margin={{ left: 24 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#ffffff14" horizontal={false} />
                    <XAxis type="number" stroke="#ffffff80" fontSize={12} allowDecimals={false} />
                    <YAxis type="category" dataKey="label" stroke="#ffffff80" fontSize={12} width={120} />
                    <Tooltip contentStyle={{ background: '#1b1530', border: '1px solid #ffffff22' }} />
                    <Bar dataKey="count" name="People" fill={CHART_COLORS[0]} radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Day by day ({campaign.timezone})</CardTitle>
            </CardHeader>
            <CardContent>
              {a.daily.length === 0 ? (
                <EmptyState title="No activity yet" />
              ) : (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={a.daily}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#ffffff14" />
                      <XAxis dataKey="date" stroke="#ffffff80" fontSize={12} />
                      <YAxis stroke="#ffffff80" fontSize={12} allowDecimals={false} />
                      <Tooltip contentStyle={{ background: '#1b1530', border: '1px solid #ffffff22' }} />
                      <Legend />
                      <Line type="monotone" dataKey="link_clicks" name="Clicks" stroke={CHART_COLORS[0]} dot={false} />
                      <Line type="monotone" dataKey="first_opens" name="First opens" stroke={CHART_COLORS[1]} dot={false} />
                      <Line type="monotone" dataKey="registrations" name="Sign-ups" stroke={CHART_COLORS[2]} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </CardContent>
          </Card>

          {a.breakdown && group !== 'none' && (
            <Card>
              <CardHeader>
                <CardTitle>{GROUPS.find((g) => g.value === group)?.label}</CardTitle>
              </CardHeader>
              <CardContent>
                <Breakdown rows={a.breakdown} group={group} />
              </CardContent>
            </Card>
          )}

          <details className="rounded-card border border-line p-4 text-sm">
            <summary className="flex cursor-pointer items-center gap-1.5 font-bold">
              <Info className="size-4" aria-hidden /> How these numbers are counted
            </summary>
            <dl className="mt-3 space-y-2">
              {Object.entries(a.definitions).map(([k, v]) => (
                <div key={k}>
                  <dt className="font-mono text-xs text-mute">{k}</dt>
                  <dd className="text-soft">{v}</dd>
                </div>
              ))}
            </dl>
          </details>
        </>
      )}
    </div>
  );
}
