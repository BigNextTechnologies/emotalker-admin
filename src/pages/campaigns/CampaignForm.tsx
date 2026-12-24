import { useEffect, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  CAMPAIGN_QUALIFICATIONS,
  CAMPAIGN_TYPES,
  checkCode,
  CODE_RE,
  RECIPIENT_MODES,
  SLUG_RE,
  USER_CODE_RE,
  UTM_RE,
  type Campaign,
  type CampaignCreate,
  type CampaignQualification,
  type CampaignType,
  type CampaignUpdate,
  type RecipientMode,
} from '@/api/campaigns';
import { getUser } from '@/api/users';
import { useCan } from '@/auth/AuthProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Field } from '@/components/common/Field';
import { applyServerErrors } from '@/lib/forms';
import { useDebounce } from '@/lib/useDebounce';
import { CAMPAIGN_QUALIFICATION_LABELS, RECIPIENT_LABELS, TYPE_LABELS } from './labels';

const n = (min: number, max: number) =>
  z.coerce
    .number({ invalid_type_error: 'Enter a number' })
    .int('Whole numbers only')
    .min(min, `At least ${min.toLocaleString('en-IN')}`)
    .max(max, `At most ${max.toLocaleString('en-IN')}`);
const optionalN = (min: number, max: number) => z.preprocess((v) => (v === '' || v == null ? null : v), n(min, max).nullable());
const localTime = z.string().refine((v) => v === '' || /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v), 'Pick a date and time');
const utm = z.string().trim().refine((v) => v === '' || UTM_RE.test(v), "Letters, digits, '.', '_' and '-' only");
const uuid = z.string().trim().refine((v) => v === '' || /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v), 'Paste the user ID');

const schema = z
  .object({
    name: z.string().trim().min(1, 'Required').max(120),
    slug: z.string().trim().toLowerCase().regex(SLUG_RE, "2–60 lowercase letters, digits, '-' or '_'"),
    referral_code: z
      .string()
      .trim()
      .toUpperCase()
      .refine((v) => v === '' || CODE_RE.test(v), "3–40 letters, digits, '-' or '_'")
      .refine((v) => v === '' || !USER_CODE_RE.test(v), 'Looks like a user’s code; pick another'),
    campaign_type: z.enum(CAMPAIGN_TYPES as [CampaignType, ...CampaignType[]]),
    description: z.string().trim().max(500),
    internal_notes: z.string().trim().max(5000),
    starts_at: localTime,
    ends_at: localTime,
    utm_source: utm,
    utm_medium: utm,
    utm_campaign: utm,
    reward_recipient_mode: z.enum(RECIPIENT_MODES as [RecipientMode, ...RecipientMode[]]),
    beneficiary_user_id: uuid,
    referrer_reward_enabled: z.boolean(),
    referrer_reward_coins: n(0, 100_000),
    friend_reward_enabled: z.boolean(),
    friend_reward_coins: n(0, 100_000),
    use_global_qualification: z.boolean(),
    qualification_event: z.enum(CAMPAIGN_QUALIFICATIONS as [CampaignQualification, ...CampaignQualification[]]),
    min_call_seconds: n(0, 3600),
    qualification_window_days: n(1, 365),
    claim_window_hours: n(1, 720),
    minimum_beneficiary_account_age_days: n(0, 3650),
    min_purchase_coins: optionalN(1, 10_000_000),
    min_purchased_coins_spent: optionalN(1, 10_000_000),
    fraud_checks_enabled: z.boolean(),
    max_lifetime_referrals: optionalN(1, 10_000_000),
    max_daily_referrals: optionalN(1, 10_000_000),
    max_network_signups_per_day: optionalN(1, 100_000),
    manual_review_threshold_per_day: optionalN(1, 10_000_000),
    hold_all_for_review: z.boolean(),
    signup_bonus_enabled: z.boolean(),
    bonus_coins: optionalN(1, 100_000),
    bonus_validity_days: optionalN(1, 3650),
    bonus_max_recipients: optionalN(1, 100_000_000),
    bonus_max_total_coins: optionalN(1, 1_000_000_000),
  })
  .refine((v) => !v.starts_at || !v.ends_at || v.ends_at > v.starts_at, { path: ['ends_at'], message: 'The end must be after the start' })
  .refine((v) => !v.referrer_reward_enabled || v.referrer_reward_coins > 0, { path: ['referrer_reward_coins'], message: 'At least 1 coin' })
  .refine((v) => !v.friend_reward_enabled || v.friend_reward_coins > 0, { path: ['friend_reward_coins'], message: 'At least 1 coin' })
  .refine((v) => !v.signup_bonus_enabled || v.bonus_coins != null, { path: ['bonus_coins'], message: 'Enter the bonus coins' });
export type CampaignValues = z.infer<typeof schema>;
type Key = keyof CampaignValues;

const IST_MS = 5.5 * 60 * 60 * 1000;
const toIstLocal = (iso: string | null | undefined) => (iso ? new Date(Date.parse(iso) + IST_MS).toISOString().slice(0, 16) : '');
const fromIstLocal = (local: string) => (local ? `${local}:00+05:30` : null);

export const DEFAULT_VALUES: CampaignValues = {
  name: '', slug: '', referral_code: '', campaign_type: 'qr_marketing', description: '', internal_notes: '', starts_at: '', ends_at: '',
  utm_source: '', utm_medium: '', utm_campaign: '', reward_recipient_mode: 'designated_account', beneficiary_user_id: '',
  referrer_reward_enabled: true, referrer_reward_coins: 100, friend_reward_enabled: true, friend_reward_coins: 50,
  use_global_qualification: false, qualification_event: 'paid_call_purchased_coins', min_call_seconds: 60, qualification_window_days: 30,
  claim_window_hours: 24, minimum_beneficiary_account_age_days: 0, min_purchase_coins: null, min_purchased_coins_spent: null,
  fraud_checks_enabled: true, max_lifetime_referrals: null, max_daily_referrals: null, max_network_signups_per_day: 5,
  manual_review_threshold_per_day: null, hold_all_for_review: false, signup_bonus_enabled: false, bonus_coins: null,
  bonus_validity_days: 30, bonus_max_recipients: null, bonus_max_total_coins: null,
};

export function toValues(c: Campaign): CampaignValues {
  return {
    name: c.name, slug: c.slug, referral_code: c.referral_code ?? '', campaign_type: c.campaign_type, description: c.description ?? '',
    internal_notes: c.internal_notes ?? '', starts_at: toIstLocal(c.starts_at), ends_at: toIstLocal(c.ends_at),
    utm_source: c.utm_source ?? '', utm_medium: c.utm_medium ?? '', utm_campaign: c.utm_campaign ?? '',
    reward_recipient_mode: c.reward_recipient_mode, beneficiary_user_id: c.beneficiary_user_id ?? '',
    referrer_reward_enabled: c.referrer_reward_enabled, referrer_reward_coins: c.referrer_reward_coins,
    friend_reward_enabled: c.friend_reward_enabled, friend_reward_coins: c.friend_reward_coins,
    use_global_qualification: c.use_global_qualification, qualification_event: c.qualification_event, min_call_seconds: c.min_call_seconds,
    qualification_window_days: c.qualification_window_days, claim_window_hours: c.claim_window_hours,
    minimum_beneficiary_account_age_days: c.minimum_beneficiary_account_age_days, min_purchase_coins: c.min_purchase_coins,
    min_purchased_coins_spent: c.min_purchased_coins_spent, fraud_checks_enabled: c.fraud_checks_enabled,
    max_lifetime_referrals: c.max_lifetime_referrals, max_daily_referrals: c.max_daily_referrals,
    max_network_signups_per_day: c.max_network_signups_per_day, manual_review_threshold_per_day: c.manual_review_threshold_per_day,
    hold_all_for_review: c.hold_all_for_review, signup_bonus_enabled: c.signup_bonus_enabled,
    bonus_coins: c.signup_bonus?.bonus_coins ?? null, bonus_validity_days: c.signup_bonus?.validity_days ?? 30,
    bonus_max_recipients: c.signup_bonus?.max_recipients ?? null, bonus_max_total_coins: c.signup_bonus?.max_total_coins ?? null,
  };
}

const SETTINGS: Key[] = [
  'name', 'slug', 'campaign_type', 'description', 'internal_notes', 'starts_at', 'ends_at', 'utm_source', 'utm_medium', 'utm_campaign',
  'reward_recipient_mode', 'beneficiary_user_id', 'referrer_reward_enabled', 'referrer_reward_coins', 'friend_reward_enabled',
  'friend_reward_coins', 'use_global_qualification', 'qualification_event', 'min_call_seconds', 'qualification_window_days',
  'claim_window_hours', 'minimum_beneficiary_account_age_days', 'min_purchase_coins', 'min_purchased_coins_spent', 'fraud_checks_enabled',
  'max_lifetime_referrals', 'max_daily_referrals', 'max_network_signups_per_day', 'manual_review_threshold_per_day', 'hold_all_for_review',
  'signup_bonus_enabled',
];
const BONUS: [Key, string][] = [
  ['bonus_coins', 'bonus_coins'], ['bonus_validity_days', 'validity_days'], ['bonus_max_recipients', 'max_recipients'], ['bonus_max_total_coins', 'max_total_coins'],
];
const TEXT_NULLABLE = new Set<Key>(['description', 'internal_notes', 'utm_source', 'utm_medium', 'utm_campaign', 'beneficiary_user_id']);

function wire(k: Key, v: CampaignValues): unknown {
  if (k === 'starts_at' || k === 'ends_at') return fromIstLocal(v[k]);
  if (TEXT_NULLABLE.has(k)) return (v[k] as string) || null;
  return v[k];
}

/** Request body: every setting for create; only what changed for edit. */
export function toBody(v: CampaignValues, initial?: CampaignValues): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  for (const k of SETTINGS) {
    if (initial && v[k] === initial[k]) continue;
    const value = wire(k, v);
    if (!initial && (value === null || value === '')) continue;
    body[k] = value;
  }
  if (v.reward_recipient_mode === 'none') {
    if (!initial || initial.referrer_reward_enabled) body.referrer_reward_enabled = false;
  }
  if (!initial) {
    if (v.referral_code) body.referral_code = v.referral_code;
  } else if (v.slug === initial.slug) {
    delete body.slug;
  }
  const bonusChanged = BONUS.some(([k]) => !initial || v[k] !== initial[k]);
  if (v.bonus_coins != null && bonusChanged) {
    body.signup_bonus = Object.fromEntries(BONUS.filter(([k]) => !initial || v[k] !== initial[k] || k === 'bonus_coins').map(([k, f]) => [f, v[k]]));
  }
  return body;
}

const SERVER_FIELDS: string[] = [...SETTINGS, 'referral_code', 'signup_bonus'];

function Section({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {hint && <p className="text-sm text-soft">{hint}</p>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function Toggle({ id, label, hint, checked, onChange, disabled }: { id: string; label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-control border border-line px-4 py-3">
      <div>
        <label htmlFor={id} className="font-bold">
          {label}
        </label>
        {hint && <p className="text-xs text-soft">{hint}</p>}
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} disabled={disabled} />
    </div>
  );
}

function CodeAvailabilityHint({ code, campaignId }: { code: string; campaignId?: string }) {
  const debounced = useDebounce(code.trim().toUpperCase(), 400);
  const enabled = CODE_RE.test(debounced) && !USER_CODE_RE.test(debounced);
  const q = useQuery({ queryKey: ['campaigns', 'code', debounced, campaignId], queryFn: ({ signal }) => checkCode(debounced, campaignId, signal), enabled });
  if (!code) return <>Leave empty to generate one from the slug.</>;
  if (!enabled || !q.data) return <>3–40 letters, digits, - or _. Checked as you type.</>;
  return q.data.available ? <span className="text-lagoon">{q.data.code} is free.</span> : <span className="text-marigold">{q.data.code} is taken.</span>;
}

function BeneficiaryPreview({ id }: { id: string }) {
  const canUsers = useCan('users.read');
  const valid = /^[0-9a-f-]{36}$/i.test(id);
  const q = useQuery({ queryKey: ['campaigns', 'beneficiary', id], queryFn: ({ signal }) => getUser(id, signal), enabled: canUsers && valid, retry: false });
  if (!valid) return <>The app user who receives the referrer reward. Copy the ID from Users.</>;
  if (!canUsers) return <>Saved; the server checks the account is active.</>;
  if (q.isLoading) return <>Looking up…</>;
  if (q.error || !q.data) return <span className="text-marigold">No user with this ID.</span>;
  const u = q.data.data;
  return (
    <span className={u.status === 'active' ? 'text-lagoon' : 'text-marigold'}>
      {u.name || 'No name'} · {u.email} · {u.status}
    </span>
  );
}

/**
 * Create or edit a campaign. Edits apply to referrals accepted afterwards; referrals already
 * accepted keep what they joined under (the server stores a snapshot).
 */
export function CampaignForm({
  campaign,
  onSubmit,
  submitLabel,
}: {
  campaign?: Campaign;
  onSubmit: (body: CampaignCreate | CampaignUpdate) => Promise<unknown>;
  submitLabel: string;
}) {
  const canManage = useCan('marketing.manage');
  const initial = campaign ? toValues(campaign) : undefined;
  const form = useForm<CampaignValues>({ resolver: zodResolver(schema), defaultValues: initial ?? DEFAULT_VALUES });
  const { register, handleSubmit, setError, watch, setValue, formState, reset, control } = form;
  const [slugTouched, setSlugTouched] = useState(!!campaign);
  const e = formState.errors;
  const readOnly = !canManage || campaign?.status === 'archived';

  const name = watch('name');
  useEffect(() => {
    if (slugTouched) return;
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
    setValue('slug', slug);
  }, [name, slugTouched, setValue]);

  const mode = watch('reward_recipient_mode');
  const event = watch('qualification_event');
  const useGlobal = watch('use_global_qualification');
  const referrerOn = watch('referrer_reward_enabled');
  const friendOn = watch('friend_reward_enabled');
  const bonusOn = watch('signup_bonus_enabled');

  const submit = handleSubmit(async (v) => {
    const body = toBody(v, initial);
    if (initial && Object.keys(body).length === 0) return;
    try {
      await onSubmit(body as CampaignCreate);
      if (campaign) reset(v);
    } catch (err) {
      applyServerErrors(err, setError, SERVER_FIELDS);
    }
  });

  const bool = (k: 'referrer_reward_enabled' | 'friend_reward_enabled' | 'use_global_qualification' | 'fraud_checks_enabled' | 'hold_all_for_review' | 'signup_bonus_enabled') => ({
    checked: watch(k),
    onChange: (v: boolean) => setValue(k, v, { shouldDirty: true }),
    disabled: readOnly,
  });

  const slugLocked = !!campaign && campaign.status !== 'draft';

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {e.root?.server && (
        <p role="alert" className="rounded-control border border-rose/40 bg-rose/[.12] px-3 py-2 text-sm text-[#FFB3C1]">
          {e.root.server.message}
        </p>
      )}
      <fieldset disabled={readOnly} className="space-y-4">
        <Section title="Campaign">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name" error={e.name?.message}>
              <Input {...register('name')} maxLength={120} placeholder="Tea Cup QR – Chennai" />
            </Field>
            <Field label="Slug" hint={slugLocked ? 'Fixed once the campaign has gone live.' : 'Used in links and reports.'} error={e.slug?.message}>
              <Input {...register('slug', { onChange: () => setSlugTouched(true) })} maxLength={60} disabled={slugLocked} className="font-mono" />
            </Field>
            <div className="space-y-1.5">
              <label htmlFor="cmp-type" className="text-sm font-bold">
                Type
              </label>
              <Controller
                control={control}
                name="campaign_type"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange} disabled={readOnly}>
                    <SelectTrigger id="cmp-type" aria-label="Type">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CAMPAIGN_TYPES.map((t) => (
                        <SelectItem key={t} value={t}>
                          {TYPE_LABELS[t]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </div>
            {!campaign && (
              <Field label="Code (optional)" hint={<CodeAvailabilityHint code={watch('referral_code')} />} error={e.referral_code?.message}>
                <Input {...register('referral_code')} maxLength={40} placeholder="TEACUP2027" className="font-mono uppercase" />
              </Field>
            )}
            <Field label="Starts (IST)" hint="Empty: as soon as it's activated" error={e.starts_at?.message}>
              <Input type="datetime-local" {...register('starts_at')} />
            </Field>
            <Field label="Ends (IST)" hint="Empty: no end date" error={e.ends_at?.message}>
              <Input type="datetime-local" {...register('ends_at')} />
            </Field>
            <Field label="Description" className="sm:col-span-2" error={e.description?.message}>
              <Input {...register('description')} maxLength={500} />
            </Field>
            <Field label="Internal notes" hint="Only admins see these." className="sm:col-span-2" error={e.internal_notes?.message}>
              <Input {...register('internal_notes')} maxLength={5000} />
            </Field>
          </div>
        </Section>

        <Section title="Rewards" hint="Coins, credited once a new user qualifies. Each referral keeps the amounts in force when the user joined.">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <label htmlFor="cmp-mode" className="text-sm font-bold">
                Who gets the referrer reward
              </label>
              <Controller
                control={control}
                name="reward_recipient_mode"
                render={({ field }) => (
                  <Select
                    value={field.value}
                    onValueChange={(v) => {
                      field.onChange(v);
                      if (v === 'none') setValue('referrer_reward_enabled', false, { shouldDirty: true });
                    }}
                    disabled={readOnly}
                  >
                    <SelectTrigger id="cmp-mode" aria-label="Who gets the referrer reward">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {RECIPIENT_MODES.map((m) => (
                        <SelectItem key={m} value={m}>
                          {RECIPIENT_LABELS[m].label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              <p className="text-xs text-mute">{RECIPIENT_LABELS[mode].hint}</p>
            </div>
            {mode !== 'none' && (
              <>
                <Field label="Reward account (user ID)" hint={<BeneficiaryPreview id={watch('beneficiary_user_id')} />} error={e.beneficiary_user_id?.message}>
                  <Input {...register('beneficiary_user_id')} className="font-mono" placeholder="00000000-0000-0000-0000-000000000000" />
                </Field>
                <Field label="Reward account must be at least (days old)" error={e.minimum_beneficiary_account_age_days?.message}>
                  <Input type="number" inputMode="numeric" className="tabular" {...register('minimum_beneficiary_account_age_days')} />
                </Field>
                <Toggle id="cmp-ref-on" label="Referrer reward" hint="Paid to the reward account" {...bool('referrer_reward_enabled')} />
                <Field label="Referrer coins" error={e.referrer_reward_coins?.message}>
                  <Input type="number" inputMode="numeric" className="tabular" disabled={!referrerOn || readOnly} {...register('referrer_reward_coins')} />
                </Field>
              </>
            )}
            <Toggle id="cmp-friend-on" label="New user reward" hint="Paid to the user who signed up" {...bool('friend_reward_enabled')} />
            <Field label="New user coins" error={e.friend_reward_coins?.message}>
              <Input type="number" inputMode="numeric" className="tabular" disabled={!friendOn || readOnly} {...register('friend_reward_coins')} />
            </Field>
          </div>
          {!referrerOn && !friendOn && (
            <p className="mt-3 text-sm text-marigold">No rewards: the campaign only counts sign-ups, and those users can still use a friend's code.</p>
          )}
        </Section>

        <Section title="Qualifying">
          <div className="grid gap-4 sm:grid-cols-2">
            <Toggle
              id="cmp-global"
              label="Use the friends' referral rule"
              hint="Copies the rule from Referral settings when each user joins"
              {...bool('use_global_qualification')}
            />
            <div />
            {!useGlobal && (
              <>
                <div className="space-y-1.5 sm:col-span-2">
                  <label htmlFor="cmp-event" className="text-sm font-bold">
                    What the new user must do
                  </label>
                  <Controller
                    control={control}
                    name="qualification_event"
                    render={({ field }) => (
                      <Select value={field.value} onValueChange={field.onChange} disabled={readOnly}>
                        <SelectTrigger id="cmp-event" aria-label="What the new user must do">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {CAMPAIGN_QUALIFICATIONS.map((q) => (
                            <SelectItem key={q} value={q}>
                              {CAMPAIGN_QUALIFICATION_LABELS[q]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                </div>
                {(event === 'paid_call' || event === 'paid_call_purchased_coins') && (
                  <Field label="Shortest call that counts (seconds)" error={e.min_call_seconds?.message}>
                    <Input type="number" inputMode="numeric" className="tabular" {...register('min_call_seconds')} />
                  </Field>
                )}
                {event === 'paid_call_purchased_coins' && (
                  <Field label="Bought coins the call must use" hint="Empty: any amount" error={e.min_purchased_coins_spent?.message}>
                    <Input type="number" inputMode="numeric" className="tabular" {...register('min_purchased_coins_spent')} />
                  </Field>
                )}
                {event === 'first_purchase' && (
                  <Field label="Smallest purchase that counts (coins)" hint="Empty: any purchase" error={e.min_purchase_coins?.message}>
                    <Input type="number" inputMode="numeric" className="tabular" {...register('min_purchase_coins')} />
                  </Field>
                )}
                <Field label="Days to qualify" hint="From sign-up, 1–365" error={e.qualification_window_days?.message}>
                  <Input type="number" inputMode="numeric" className="tabular" {...register('qualification_window_days')} />
                </Field>
                <Field label="Hours after sign-up the code still applies" hint="1–720" error={e.claim_window_hours?.message}>
                  <Input type="number" inputMode="numeric" className="tabular" {...register('claim_window_hours')} />
                </Field>
              </>
            )}
          </div>
        </Section>

        <Section title="Limits and fraud checks" hint="Platform checks (one referral per account, network velocity) always run.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Most referrals in total" hint="Empty: no limit" error={e.max_lifetime_referrals?.message}>
              <Input type="number" inputMode="numeric" className="tabular" {...register('max_lifetime_referrals')} />
            </Field>
            <Field label="Most referrals per day" hint="Empty: no limit" error={e.max_daily_referrals?.message}>
              <Input type="number" inputMode="numeric" className="tabular" {...register('max_daily_referrals')} />
            </Field>
            <Toggle id="cmp-fraud" label="Campaign fraud checks" hint="Network and daily review limits below" {...bool('fraud_checks_enabled')} />
            <Toggle id="cmp-hold" label="Hold every referral for review" hint="Nobody is paid until an admin approves" {...bool('hold_all_for_review')} />
            <Field label="Sign-ups per network per day" hint="Above this, referrals are held" error={e.max_network_signups_per_day?.message}>
              <Input type="number" inputMode="numeric" className="tabular" {...register('max_network_signups_per_day')} />
            </Field>
            <Field label="Referrals per day before review" hint="Above this, referrals are held" error={e.manual_review_threshold_per_day?.message}>
              <Input type="number" inputMode="numeric" className="tabular" {...register('manual_review_threshold_per_day')} />
            </Field>
          </div>
        </Section>

        <Section title="Welcome bonus" hint="Promotional coins for every new user from this campaign, credited at sign-up. Paid only while the campaign is active.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Toggle id="cmp-bonus" label="Pay a welcome bonus" {...bool('signup_bonus_enabled')} />
            <div />
            {(bonusOn || campaign?.signup_bonus) && (
              <>
                <Field label="Bonus coins" error={e.bonus_coins?.message}>
                  <Input type="number" inputMode="numeric" className="tabular" {...register('bonus_coins')} />
                </Field>
                <Field label="Days before unspent bonus coins expire" error={e.bonus_validity_days?.message}>
                  <Input type="number" inputMode="numeric" className="tabular" {...register('bonus_validity_days')} />
                </Field>
                <Field label="Most users who get it" hint="Empty: no limit" error={e.bonus_max_recipients?.message}>
                  <Input type="number" inputMode="numeric" className="tabular" {...register('bonus_max_recipients')} />
                </Field>
                <Field label="Most bonus coins in total" hint="Empty: no limit" error={e.bonus_max_total_coins?.message}>
                  <Input type="number" inputMode="numeric" className="tabular" {...register('bonus_max_total_coins')} />
                </Field>
              </>
            )}
          </div>
        </Section>

        <Section title="Link tags (UTM)" hint="Added to the campaign's links. Leave empty for defaults based on the type and slug.">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="utm_source" error={e.utm_source?.message}>
              <Input {...register('utm_source')} maxLength={100} className="font-mono" />
            </Field>
            <Field label="utm_medium" error={e.utm_medium?.message}>
              <Input {...register('utm_medium')} maxLength={100} className="font-mono" />
            </Field>
            <Field label="utm_campaign" error={e.utm_campaign?.message}>
              <Input {...register('utm_campaign')} maxLength={100} className="font-mono" />
            </Field>
          </div>
        </Section>
      </fieldset>

      {!readOnly && (
        <div className="flex gap-2">
          <Button type="submit" variant="primary" loading={formState.isSubmitting} disabled={!!campaign && !formState.isDirty}>
            {submitLabel}
          </Button>
          {campaign && (
            <Button type="button" onClick={() => reset(initial)} disabled={!formState.isDirty || formState.isSubmitting}>
              Undo changes
            </Button>
          )}
        </div>
      )}
    </form>
  );
}
