import { useState } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Download } from 'lucide-react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import {
  ATTRIBUTION_SOURCES,
  exportReferrals,
  getReferralSettings,
  getReferralStats,
  listReferrals,
  REFERRAL_STATUSES,
  updateReferralSettings,
  type QualificationEvent,
  type ReferralItem,
  type ReferralSettings,
  type ReferralSettingsUpdate,
} from '@/api/referrals';
import { useCan } from '@/auth/AuthProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { DataTable } from '@/components/common/DataTable';
import { RelativeTime, ExactTime } from '@/components/common/DateTime';
import { Field } from '@/components/common/Field';
import { PageHeader } from '@/components/common/PageHeader';
import { PAGE_SIZES, Pagination } from '@/components/common/Pagination';
import { Pill } from '@/components/common/Pill';
import { EmptyState, ErrorState } from '@/components/common/States';
import { applyServerErrors, toastError } from '@/lib/forms';
import { formatNumber, formatPercent, istDateString } from '@/lib/format';
import { bool, int, oneOf, oneOfDefault, str, useUrlState } from '@/lib/urlState';
import { CHART_COLORS } from '@/pages/offers/OffersAnalytics';
import { ReferralSheet, ReferralStatusPill, referralStatusLabel, SOURCE_LABELS } from './ReferralSheet';

const TABS = ['overview', 'referrals', 'settings'] as const;
const ALL = '__all';

const urlSchema = {
  tab: oneOfDefault(TABS, 'overview'),
  page: int(1, { min: 1 }),
  limit: int(25, { allowed: PAGE_SIZES }),
  status: oneOf(REFERRAL_STATUSES),
  source: oneOf(ATTRIBUTION_SOURCES),
  flagged: bool,
  search: str,
};

// ---------------------------------------------------------------------------
// Overview

function Stat({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: string }) {
  return (
    <Card className="p-4">
      <p className="text-xs font-bold uppercase tracking-wide text-mute">{label}</p>
      <p className={`mt-1.5 font-display text-xl font-extrabold tabular ${tone ?? ''}`}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-soft">{hint}</p>}
    </Card>
  );
}

function Overview() {
  const [days, setDays] = useState(30);
  const query = { date_from: new Date(Date.now() - days * 86_400_000).toISOString() };
  const q = useQuery({ queryKey: ['referrals', 'stats', days], queryFn: ({ signal }) => getReferralStats(query, signal) });
  if (q.isLoading) return <Skeleton className="h-96 rounded-card" />;
  if (q.error || !q.data) return <Card><ErrorState error={q.error} onRetry={() => q.refetch()} /></Card>;
  const { funnel, daily, top_referrers: top } = q.data;
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Label htmlFor="ref-period">Period</Label>
        <Select value={String(days)} onValueChange={(v) => setDays(Number(v))}>
          <SelectTrigger id="ref-period" className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            {[7, 30, 90, 365].map((d) => <SelectItem key={d} value={String(d)}>Last {d} days</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <section aria-label="Referral funnel" className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Links created" value={formatNumber(funnel.links_created)} />
        <Stat label="Shares" value={formatNumber(funnel.links_shared)} />
        <Stat label="Link clicks" value={formatNumber(funnel.links_opened)} hint="Clicks, not installs" />
        <Stat label="Install attributions" value={formatNumber(funnel.installs_attributed)} />
        <Stat label="Sign-ups" value={formatNumber(funnel.registrations)} />
        <Stat label="Rewarded" value={formatNumber(funnel.rewarded)} hint={`${formatPercent(funnel.registration_to_reward_rate)} of sign-ups`} tone="text-lagoon" />
        <Stat label="Qualified" value={formatNumber(funnel.qualified)} />
        <Stat label="Held for review" value={formatNumber(funnel.held_for_review)} tone={funnel.held_for_review ? 'text-marigold' : ''} />
        <Stat label="Rejected" value={formatNumber(funnel.rejected)} />
        <Stat label="Expired" value={formatNumber(funnel.expired)} />
        <Stat label="Coins awarded" value={formatNumber(funnel.coins_awarded)} tone="text-marigold" />
      </section>
      <Card>
        <CardContent>
          <h2 className="mb-3 font-bold">Daily activity</h2>
          <div className="h-64" role="img" aria-label="Daily link clicks, sign-ups and rewards">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={daily}>
                <CartesianGrid stroke="#47295E" strokeDasharray="3 3" />
                <XAxis dataKey="date" stroke="#B49DBC" fontSize={12} />
                <YAxis allowDecimals={false} stroke="#B49DBC" fontSize={12} />
                <Tooltip contentStyle={{ background: '#2D1840', border: '1px solid #47295E' }} />
                <Legend />
                <Line type="monotone" dataKey="links_opened" name="Link clicks" stroke={CHART_COLORS[3]} dot={false} />
                <Line type="monotone" dataKey="registrations" name="Sign-ups" stroke={CHART_COLORS[1]} dot={false} />
                <Line type="monotone" dataKey="rewarded" name="Rewarded" stroke={CHART_COLORS[2]} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardContent>
          <h2 className="mb-3 font-bold">Top referrers</h2>
          {top.length === 0 ? (
            <p className="text-sm text-soft">No referrals in this period.</p>
          ) : (
            <table className="w-full text-sm">
              <caption className="sr-only">Top referrers</caption>
              <thead>
                <tr className="text-left text-xs uppercase text-mute">
                  <th className="py-1">Referrer</th>
                  <th className="py-1 text-right">Referrals</th>
                  <th className="py-1 text-right">Rewarded</th>
                  <th className="py-1 text-right">Coins earned</th>
                </tr>
              </thead>
              <tbody>
                {top.map((t) => (
                  <tr key={t.user_id} className="border-t border-line/50">
                    <td className="py-1.5">{t.name || 'No name'}</td>
                    <td className="py-1.5 text-right tabular">{formatNumber(t.referrals)}</td>
                    <td className="py-1.5 text-right tabular">{formatNumber(t.rewarded)}</td>
                    <td className="py-1.5 text-right tabular">{formatNumber(t.coins_earned)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Referrals table

const columns: ColumnDef<ReferralItem, unknown>[] = [
  {
    id: 'referrer',
    header: 'Referrer',
    meta: { primary: true },
    cell: ({ row }) => (
      <div className="min-w-0">
        <p className="font-bold">{row.original.referrer.name || 'No name'}</p>
        <p className="truncate font-mono text-xs text-soft">{row.original.referral_code}</p>
      </div>
    ),
  },
  {
    id: 'friend',
    header: 'Invited friend',
    cell: ({ row }) => (
      <div className="min-w-0">
        <p>{row.original.referred.name || 'No name'}</p>
        <p className="truncate text-xs text-soft">{row.original.referred.email}</p>
      </div>
    ),
  },
  {
    id: 'status',
    header: 'Status',
    cell: ({ row }) => (
      <span className="flex flex-wrap gap-1">
        <ReferralStatusPill status={row.original.status} />
        {row.original.flagged && <Pill tone="marigold">Flagged</Pill>}
      </span>
    ),
  },
  { id: 'source', header: 'Source', meta: { hideOnMobile: true }, cell: ({ row }) => (row.original.attribution_source ? SOURCE_LABELS[row.original.attribution_source] ?? row.original.attribution_source : '—') },
  { id: 'coins', header: 'Coins', meta: { className: 'text-right' }, cell: ({ row }) => formatNumber(row.original.referrer_coins + row.original.referred_coins) },
  { id: 'created', header: 'Signed up', cell: ({ row }) => <RelativeTime value={row.original.created_at} /> },
];

function ReferralsTable() {
  const [f, set] = useUrlState(urlSchema);
  const [open, setOpen] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const filters = { search: f.search, status: f.status, source: f.source, flagged: f.flagged };
  const query = { ...filters, page: f.page, limit: f.limit };
  const q = useQuery({ queryKey: ['referrals', 'list', query], queryFn: ({ signal }) => listReferrals(query, signal), placeholderData: keepPreviousData });
  const d = q.data;

  const onExport = async () => {
    setExporting(true);
    try {
      const blob = await exportReferrals(filters);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `emotalker-referrals-${istDateString()}.csv`;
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
      <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_180px_180px_160px_auto] sm:items-end">
        <div className="space-y-1.5">
          <Label htmlFor="ref-search">Search</Label>
          <Input
            id="ref-search"
            type="search"
            defaultValue={f.search ?? ''}
            key={f.search ?? ''}
            placeholder="Code, name, email or ID"
            onBlur={(e) => set({ search: e.target.value.trim() || undefined, page: 1 })}
            onKeyDown={(e) => e.key === 'Enter' && set({ search: e.currentTarget.value.trim() || undefined, page: 1 })}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ref-status">Status</Label>
          <Select value={f.status ?? ALL} onValueChange={(v) => set({ status: v === ALL ? undefined : (v as typeof f.status), page: 1 })}>
            <SelectTrigger id="ref-status"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All statuses</SelectItem>
              {REFERRAL_STATUSES.map((s) => <SelectItem key={s} value={s}>{referralStatusLabel(s)}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ref-source">Source</Label>
          <Select value={f.source ?? ALL} onValueChange={(v) => set({ source: v === ALL ? undefined : (v as typeof f.source), page: 1 })}>
            <SelectTrigger id="ref-source"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All sources</SelectItem>
              {ATTRIBUTION_SOURCES.map((s) => <SelectItem key={s} value={s}>{SOURCE_LABELS[s]}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ref-flagged">Fraud signals</Label>
          <Select value={f.flagged === undefined ? ALL : String(f.flagged)} onValueChange={(v) => set({ flagged: v === ALL ? undefined : v === 'true', page: 1 })}>
            <SelectTrigger id="ref-flagged"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Any</SelectItem>
              <SelectItem value="true">Flagged</SelectItem>
              <SelectItem value="false">Not flagged</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <Button onClick={onExport} loading={exporting}>
          <Download aria-hidden /> Export CSV
        </Button>
      </div>
      <Card>
        <DataTable
          caption="Referrals"
          columns={columns}
          data={d?.items}
          isLoading={q.isLoading}
          error={q.error}
          onRetry={() => q.refetch()}
          getRowId={(r) => r.id}
          onRowClick={(r) => setOpen(r.id)}
          rowLabel={(r) => `Open referral of ${r.referred.name || 'a friend'} by ${r.referrer.name || 'a referrer'}`}
          empty={<EmptyState title="No referrals" hint="Referrals appear here once invited friends sign up." />}
        />
        {d && d.items.length > 0 && (
          <Pagination page={d.page} pages={Math.max(1, Math.ceil(d.total / d.limit))} total={d.total} limit={f.limit} onPage={(p) => set({ page: p })} onLimit={(l) => set({ limit: l, page: 1 })} />
        )}
      </Card>
      {open && <ReferralSheet id={open} onClose={() => setOpen(null)} />}
    </>
  );
}

// ---------------------------------------------------------------------------
// Settings

const whole = (min: number, max: number) =>
  z.coerce.number({ invalid_type_error: 'Enter a number' }).int('Whole numbers only').min(min, `At least ${min}`).max(max, `At most ${max}`);

const QUALIFICATIONS: { value: QualificationEvent; label: string }[] = [
  { value: 'paid_call_purchased_coins', label: 'First paid call using purchased coins' },
  { value: 'paid_call', label: 'First paid call (bonus coins count)' },
  { value: 'first_purchase', label: 'First coin purchase' },
];

const schema = z
  .object({
    enabled: z.boolean(),
    referrer_reward_coins: whole(1, 100_000),
    referred_user_reward_coins: whole(1, 100_000),
    qualification_event: z.enum(['paid_call_purchased_coins', 'paid_call', 'first_purchase']),
    min_call_seconds: whole(0, 86_400),
    claim_window_hours: whole(1, 720),
    qualification_window_days: whole(1, 365),
    max_referrals_per_user: z.union([z.literal(''), whole(1, 100_000)]),
    minimum_account_age_days: whole(0, 3650),
    max_attributions_per_ip_per_day: whole(1, 10_000),
    max_referrals_per_referrer_per_day: whole(1, 10_000),
    campaign_start_at: z.string(),
    campaign_end_at: z.string(),
  })
  .refine((v) => !v.campaign_start_at || !v.campaign_end_at || v.campaign_end_at > v.campaign_start_at, {
    path: ['campaign_end_at'],
    message: 'End must be after start',
  });
type Values = z.infer<typeof schema>;

// datetime-local works in the admin's local time; the API takes ISO with a timezone.
const toLocalInput = (iso: string | null | undefined) => {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : null);

function toValues(s: ReferralSettings): Values {
  return {
    enabled: s.enabled,
    referrer_reward_coins: s.referrer_reward_coins,
    referred_user_reward_coins: s.referred_user_reward_coins,
    qualification_event: s.qualification_event,
    min_call_seconds: s.min_call_seconds,
    claim_window_hours: s.claim_window_hours,
    qualification_window_days: s.qualification_window_days,
    max_referrals_per_user: s.max_referrals_per_user ?? '',
    minimum_account_age_days: s.minimum_account_age_days,
    max_attributions_per_ip_per_day: s.max_attributions_per_ip_per_day,
    max_referrals_per_referrer_per_day: s.max_referrals_per_referrer_per_day,
    campaign_start_at: toLocalInput(s.campaign_start_at),
    campaign_end_at: toLocalInput(s.campaign_end_at),
  };
}

function toBody(v: Values): Required<ReferralSettingsUpdate> {
  return {
    ...v,
    max_referrals_per_user: v.max_referrals_per_user === '' ? null : v.max_referrals_per_user,
    campaign_start_at: fromLocalInput(v.campaign_start_at),
    campaign_end_at: fromLocalInput(v.campaign_end_at),
  } as Required<ReferralSettingsUpdate>;
}

const NUMBER_FIELDS: { key: keyof Values; label: string; hint: string }[] = [
  { key: 'referrer_reward_coins', label: 'Referrer reward (coins)', hint: 'Per successful referral' },
  { key: 'referred_user_reward_coins', label: 'Friend reward (coins)', hint: 'For the invited friend' },
  { key: 'min_call_seconds', label: 'Minimum call length (seconds)', hint: 'For call-based qualification' },
  { key: 'qualification_window_days', label: 'Days to qualify', hint: 'After sign-up; later referrals expire' },
  { key: 'claim_window_hours', label: 'Hours to enter a code', hint: 'After sign-up; applies to new sign-ups' },
  { key: 'max_referrals_per_user', label: 'Max referrals per referrer', hint: 'Empty for no limit' },
  { key: 'minimum_account_age_days', label: 'Referrer account age (days)', hint: 'Before their code works' },
  { key: 'max_attributions_per_ip_per_day', label: 'Sign-ups per network per day', hint: 'More are held for review' },
  { key: 'max_referrals_per_referrer_per_day', label: 'Referrals per referrer per day', hint: 'More are held for review' },
];
const FIELDS = [...NUMBER_FIELDS.map((f) => f.key), 'enabled', 'qualification_event', 'campaign_start_at', 'campaign_end_at'] as const;

function SettingsForm() {
  const qc = useQueryClient();
  const canManage = useCan('referrals.manage');
  const q = useQuery({ queryKey: ['referrals', 'settings'], queryFn: ({ signal }) => getReferralSettings(signal) });
  const form = useForm<Values>({ resolver: zodResolver(schema), values: q.data ? toValues(q.data) : undefined });
  const { register, handleSubmit, setError, watch, setValue, formState, reset } = form;

  if (q.isLoading) return <Skeleton className="h-96 rounded-card" />;
  if (q.error || !q.data) return <Card><ErrorState error={q.error} onRetry={() => q.refetch()} /></Card>;
  const initial = toBody(toValues(q.data));

  const onSubmit = handleSubmit(async (v) => {
    const next = toBody(v);
    const body: ReferralSettingsUpdate = {};
    for (const k of Object.keys(next) as (keyof typeof next)[]) if (next[k] !== initial[k]) (body as Record<string, unknown>)[k] = next[k];
    if (Object.keys(body).length === 0) return;
    try {
      const saved = await updateReferralSettings(body);
      qc.setQueryData(['referrals', 'settings'], saved);
      reset(toValues(saved));
      toast.success('Referral settings saved.');
    } catch (e) {
      applyServerErrors(e, setError, FIELDS);
    }
  });

  return (
    <Card>
      <CardContent>
        <form onSubmit={onSubmit} noValidate className="space-y-5" aria-label="Referral settings">
          {formState.errors.root?.server && (
            <p role="alert" className="rounded-control border border-rose/40 bg-rose/[.12] px-3 py-2 text-sm text-[#FFB3C1]">
              {formState.errors.root.server.message}
            </p>
          )}
          <div className="flex items-center justify-between gap-4 rounded-control border border-line px-4 py-3">
            <div>
              <label htmlFor="ref-enabled" className="font-bold">Referral program on</label>
              <p className="text-xs text-soft">Off stops new referrals. Friends already invited can still earn their reward.</p>
            </div>
            <Switch id="ref-enabled" checked={watch('enabled')} onCheckedChange={(v) => setValue('enabled', v, { shouldDirty: true })} disabled={!canManage} />
          </div>
          <fieldset disabled={!canManage} className="grid gap-4 sm:grid-cols-2">
            <legend className="sr-only">Rewards and rules</legend>
            <Field label="Friend qualifies with" hint="What the friend must do for both to be rewarded">
              <Select value={watch('qualification_event')} onValueChange={(v) => setValue('qualification_event', v as QualificationEvent, { shouldDirty: true })} disabled={!canManage}>
                <SelectTrigger aria-label="Friend qualifies with"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {QUALIFICATIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
            {NUMBER_FIELDS.map((f) => (
              <Field key={f.key} label={f.label} hint={f.hint} error={formState.errors[f.key]?.message}>
                <Input type="number" inputMode="numeric" className="tabular" {...register(f.key)} />
              </Field>
            ))}
            <Field label="Campaign start (optional)" hint="Your local time" error={formState.errors.campaign_start_at?.message}>
              <Input type="datetime-local" {...register('campaign_start_at')} />
            </Field>
            <Field label="Campaign end (optional)" hint="Your local time" error={formState.errors.campaign_end_at?.message}>
              <Input type="datetime-local" {...register('campaign_end_at')} />
            </Field>
          </fieldset>
          <p className="text-xs text-soft">
            New amounts apply to rewards credited from now on. Last changed <ExactTime value={q.data.updated_at} />.
          </p>
          {canManage && (
            <div className="flex gap-2">
              <Button type="submit" variant="primary" loading={formState.isSubmitting} disabled={!formState.isDirty}>
                Save settings
              </Button>
              <Button type="button" onClick={() => reset(toValues(q.data))} disabled={!formState.isDirty || formState.isSubmitting}>
                Undo changes
              </Button>
            </div>
          )}
        </form>
      </CardContent>
    </Card>
  );
}

export function ReferralsPage() {
  const [f, set] = useUrlState(urlSchema);
  const canManage = useCan('referrals.manage');
  return (
    <>
      <PageHeader
        title="Referrals"
        description={canManage ? 'Refer & Earn results, referrals held for review, and program settings.' : 'Refer & Earn results and referrals. Your role can view but not change them.'}
      />
      <Tabs value={f.tab} onValueChange={(v) => set({ tab: v as (typeof TABS)[number], page: 1 })}>
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="referrals">Referrals</TabsTrigger>
          <TabsTrigger value="settings">Settings</TabsTrigger>
        </TabsList>
        <TabsContent value="overview"><Overview /></TabsContent>
        <TabsContent value="referrals"><ReferralsTable /></TabsContent>
        <TabsContent value="settings"><SettingsForm /></TabsContent>
      </Tabs>
    </>
  );
}
