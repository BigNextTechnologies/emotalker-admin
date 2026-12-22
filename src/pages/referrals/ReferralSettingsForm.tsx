import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import {
  getReferralSettings,
  QUALIFICATION_EVENTS,
  updateReferralSettings,
  type QualificationEvent,
  type ReferralSettings,
  type ReferralSettingsUpdate,
} from '@/api/referrals';
import { useCan } from '@/auth/AuthProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Skeleton } from '@/components/ui/skeleton';
import { Field } from '@/components/common/Field';
import { ExactTime } from '@/components/common/DateTime';
import { ErrorState } from '@/components/common/States';
import { applyServerErrors } from '@/lib/forms';

export const QUALIFICATION_LABELS: Record<QualificationEvent, string> = {
  paid_call_purchased_coins: 'Friend makes a paid call with coins they bought',
  paid_call: 'Friend makes any paid call',
  first_purchase: 'Friend buys coins for the first time',
};

// Limits mirror ReferralSettingsUpdate in app/schemas/referral_program.py.
const n = (min: number, max: number) =>
  z.coerce
    .number({ invalid_type_error: 'Enter a number' })
    .int('Whole numbers only')
    .min(min, `At least ${min.toLocaleString('en-IN')}`)
    .max(max, `At most ${max.toLocaleString('en-IN')}`);
const optionalN = (min: number, max: number) => z.preprocess((v) => (v === '' || v == null ? null : v), n(min, max).nullable());
const localTime = z.string().refine((v) => v === '' || /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v), 'Pick a date and time');

const schema = z
  .object({
    enabled: z.boolean(),
    referrer_reward_coins: n(1, 100_000),
    referred_user_reward_coins: n(1, 100_000),
    qualification_event: z.enum(QUALIFICATION_EVENTS as [QualificationEvent, ...QualificationEvent[]]),
    min_call_seconds: n(0, 86_400),
    qualification_window_days: n(1, 365),
    claim_window_hours: n(1, 720),
    minimum_account_age_days: n(0, 3650),
    max_referrals_per_user: optionalN(1, 100_000),
    max_referrals_per_referrer_per_day: n(1, 10_000),
    max_attributions_per_ip_per_day: n(1, 10_000),
    campaign_start_at: localTime,
    campaign_end_at: localTime,
  })
  .refine((v) => !v.campaign_start_at || !v.campaign_end_at || v.campaign_end_at > v.campaign_start_at, {
    path: ['campaign_end_at'],
    message: 'The end must be after the start',
  });
type Values = z.infer<typeof schema>;
type Key = keyof Values;

const IST_MS = 5.5 * 60 * 60 * 1000;
/** ISO instant → "YYYY-MM-DDTHH:mm" in IST for a datetime-local input. */
function toIstLocal(iso: string | null): string {
  return iso ? new Date(Date.parse(iso) + IST_MS).toISOString().slice(0, 16) : '';
}
function fromIstLocal(local: string): string | null {
  return local ? `${local}:00+05:30` : null;
}

function toValues(s: ReferralSettings): Values {
  return {
    enabled: s.enabled,
    referrer_reward_coins: s.referrer_reward_coins,
    referred_user_reward_coins: s.referred_user_reward_coins,
    qualification_event: s.qualification_event,
    min_call_seconds: s.min_call_seconds,
    qualification_window_days: s.qualification_window_days,
    claim_window_hours: s.claim_window_hours,
    minimum_account_age_days: s.minimum_account_age_days,
    max_referrals_per_user: s.max_referrals_per_user,
    max_referrals_per_referrer_per_day: s.max_referrals_per_referrer_per_day,
    max_attributions_per_ip_per_day: s.max_attributions_per_ip_per_day,
    campaign_start_at: toIstLocal(s.campaign_start_at),
    campaign_end_at: toIstLocal(s.campaign_end_at),
  };
}

const FIELDS: Key[] = [
  'enabled', 'referrer_reward_coins', 'referred_user_reward_coins', 'qualification_event', 'min_call_seconds', 'qualification_window_days',
  'claim_window_hours', 'minimum_account_age_days', 'max_referrals_per_user', 'max_referrals_per_referrer_per_day', 'max_attributions_per_ip_per_day',
  'campaign_start_at', 'campaign_end_at',
];

type NumberKey = Exclude<Key, 'enabled' | 'qualification_event' | 'campaign_start_at' | 'campaign_end_at'>;
const GROUPS: { title: string; fields: { key: NumberKey; label: string; hint: string }[] }[] = [
  {
    title: 'Rewards',
    fields: [
      { key: 'referrer_reward_coins', label: 'Coins for the referrer', hint: 'Per successful referral, 1–1,00,000' },
      { key: 'referred_user_reward_coins', label: 'Coins for the invited friend', hint: '1–1,00,000' },
    ],
  },
  {
    title: 'Qualifying',
    fields: [
      { key: 'min_call_seconds', label: 'Shortest call that counts (seconds)', hint: 'For call-based qualifying, 0–86,400' },
      { key: 'qualification_window_days', label: 'Days the friend has to qualify', hint: 'From when they were referred, 1–365' },
      { key: 'claim_window_hours', label: 'Hours after signup to enter a code', hint: 'Applies to new signups, 1–720' },
      { key: 'minimum_account_age_days', label: 'Referrer account age (days)', hint: 'Before their code is accepted, 0–3,650' },
    ],
  },
  {
    title: 'Limits and fraud checks',
    fields: [
      { key: 'max_referrals_per_user', label: 'Lifetime referrals per referrer', hint: 'Leave empty for no cap' },
      { key: 'max_referrals_per_referrer_per_day', label: 'Referrals per referrer per day', hint: 'Above this, referrals are held for review' },
      { key: 'max_attributions_per_ip_per_day', label: 'Signups per network per day', hint: 'Above this, referrals are held for review' },
    ],
  },
];

export function ReferralSettingsForm() {
  const qc = useQueryClient();
  const canManage = useCan('referrals.manage');
  const q = useQuery({ queryKey: ['referrals', 'settings'], queryFn: ({ signal }) => getReferralSettings(signal) });
  const form = useForm<Values>({ resolver: zodResolver(schema), values: q.data ? toValues(q.data) : undefined });
  const { register, handleSubmit, setError, watch, setValue, formState, reset } = form;

  if (q.isLoading) return <Skeleton className="h-96 rounded-card" />;
  if (q.error || !q.data) return <Card><ErrorState error={q.error} onRetry={() => q.refetch()} /></Card>;
  const initial = toValues(q.data);

  const onSubmit = handleSubmit(async (v) => {
    const body: Record<string, unknown> = {};
    for (const k of FIELDS) {
      if (v[k] === initial[k]) continue;
      body[k] = k === 'campaign_start_at' || k === 'campaign_end_at' ? fromIstLocal(v[k]) : v[k];
    }
    if (Object.keys(body).length === 0) return;
    try {
      const saved = await updateReferralSettings(body as ReferralSettingsUpdate);
      qc.setQueryData(['referrals', 'settings'], saved);
      reset(toValues(saved));
      toast.success('Referral settings saved. New amounts apply to rewards credited from now on.');
    } catch (e) {
      applyServerErrors(e, setError, FIELDS);
    }
  });

  const event = watch('qualification_event');
  const e = formState.errors;

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {e.root?.server && (
        <p role="alert" className="rounded-control border border-rose/40 bg-rose/[.12] px-3 py-2 text-sm text-[#FFB3C1]">
          {e.root.server.message}
        </p>
      )}
      <Card>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between gap-4 rounded-control border border-line px-4 py-3">
            <div>
              <label htmlFor="ref-enabled" className="font-bold">Referral program on</label>
              <p className="text-xs text-soft">Off stops new referrals. Referrals already started can still qualify and get rewarded.</p>
            </div>
            <Switch id="ref-enabled" checked={watch('enabled')} onCheckedChange={(v) => setValue('enabled', v, { shouldDirty: true })} disabled={!canManage} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ref-event">What the friend must do to qualify</Label>
            <Select value={event} onValueChange={(v) => setValue('qualification_event', v as QualificationEvent, { shouldDirty: true })} disabled={!canManage}>
              <SelectTrigger id="ref-event" aria-label="What the friend must do to qualify">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {QUALIFICATION_EVENTS.map((k) => (
                  <SelectItem key={k} value={k}>
                    {QUALIFICATION_LABELS[k]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {GROUPS.map((g) => (
        <Card key={g.title}>
          <CardHeader>
            <CardTitle>{g.title}</CardTitle>
          </CardHeader>
          <CardContent>
            <fieldset disabled={!canManage} className="grid gap-4 sm:grid-cols-2">
              <legend className="sr-only">{g.title}</legend>
              {g.fields.map((f) => (
                <Field key={f.key} label={f.label} hint={f.hint} error={e[f.key]?.message}>
                  <Input type="number" inputMode="numeric" step={1} className="tabular" {...register(f.key)} />
                </Field>
              ))}
            </fieldset>
          </CardContent>
        </Card>
      ))}

      <Card>
        <CardHeader>
          <CardTitle>Campaign dates (IST)</CardTitle>
        </CardHeader>
        <CardContent>
          <fieldset disabled={!canManage} className="grid gap-4 sm:grid-cols-2">
            <legend className="sr-only">Campaign dates</legend>
            <Field label="Starts" hint="Empty for no start date" error={e.campaign_start_at?.message}>
              <Input type="datetime-local" {...register('campaign_start_at')} />
            </Field>
            <Field label="Ends" hint="Empty for no end date" error={e.campaign_end_at?.message}>
              <Input type="datetime-local" {...register('campaign_end_at')} />
            </Field>
          </fieldset>
        </CardContent>
      </Card>

      <p className="text-xs text-soft">
        Last changed <ExactTime value={q.data.updated_at} />. Every change is recorded in the audit log.
      </p>
      {canManage && (
        <div className="flex gap-2">
          <Button type="submit" variant="primary" loading={formState.isSubmitting} disabled={!formState.isDirty}>
            Save settings
          </Button>
          <Button type="button" onClick={() => reset(initial)} disabled={!formState.isDirty || formState.isSubmitting}>
            Undo changes
          </Button>
        </div>
      )}
    </form>
  );
}
