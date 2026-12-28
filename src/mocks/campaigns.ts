/**
 * In-memory marketing campaigns for dev and tests. Mirrors the backend's rules:
 * draft → active ⇄ paused → completed → archived, code changes only in draft or
 * paused, utm_content unique per campaign, expenses voided not deleted.
 */
import { http, HttpResponse, type DefaultBodyType, type StrictRequest } from 'msw';
import type { Schemas } from '@/api/types';
import type { Permission } from '@/auth/permissions';

type Campaign = Schemas['MarketingCampaignData'];
type ReferralDetail = Schemas['AdminReferralDetail'];
type Party = { user_id: string; name: string | null; email: string | null };
type Admin = { id: string };

export type CampaignStore = {
  campaigns: Campaign[];
  events: Schemas['CampaignEvent'][];
};

const LINK_BASE = 'https://emotalker.com/go/ref/';
const DEFAULT_UTM: Record<string, [string, string]> = {
  qr_marketing: ['qr_code', 'qr'], influencer: ['influencer', 'social'], social_media: ['social', 'social'],
  college: ['college', 'offline'], affiliate: ['affiliate', 'referral'], offline: ['offline', 'print'], other: ['marketing', 'referral'],
};
const TRANSITIONS: Record<string, [string[], Campaign['status']]> = {
  activate: [['draft', 'paused', 'completed'], 'active'],
  pause: [['active'], 'paused'],
  complete: [['active', 'paused'], 'completed'],
  archive: [['draft', 'active', 'paused', 'completed'], 'archived'],
};
const CODE_RE = /^[A-Z0-9][A-Z0-9_-]{2,39}$/;
const USER_CODE_RE = /^[0-9A-F]{10}$/;

export function linkFor(c: Pick<Campaign, 'utm_source' | 'utm_medium' | 'utm_campaign'>, code: string, content?: string) {
  const p = new URLSearchParams();
  if (c.utm_source) p.set('utm_source', c.utm_source);
  if (c.utm_medium) p.set('utm_medium', c.utm_medium);
  if (c.utm_campaign) p.set('utm_campaign', c.utm_campaign);
  if (content) p.set('utm_content', content);
  return `${LINK_BASE}${code}?${p.toString()}`;
}

function relink(c: Campaign) {
  c.link = c.referral_code ? linkFor(c, c.referral_code) : null;
  c.batches = c.batches.map((b) => ({ ...b, link: c.referral_code ? linkFor(c, c.referral_code, b.utm_content) : null }));
  c.accepting_referrals = c.status === 'active' && (!c.starts_at || Date.parse(c.starts_at) <= Date.now()) && (!c.ends_at || Date.parse(c.ends_at) > Date.now());
  c.code_change_allowed = c.status === 'draft' || c.status === 'paused';
  c.updated_at = new Date().toISOString();
}

function base(id: string, name: string, slug: string, code: string, created: string): Campaign {
  return {
    id, name, slug, description: null, campaign_type: 'qr_marketing', status: 'draft', accepting_referrals: false, referral_code: code, link: null,
    code_history: [{ code, is_active: true, created_at: created, retired_at: null }], code_change_allowed: true, starts_at: null, ends_at: null,
    timezone: 'Asia/Kolkata', internal_notes: null, utm_source: 'qr_code', utm_medium: 'qr', utm_campaign: slug,
    reward_recipient_mode: 'none', beneficiary_user_id: null, beneficiary: null, reward_type: 'fixed_coins',
    referrer_reward_enabled: false, referrer_reward_coins: 0, friend_reward_enabled: false, friend_reward_coins: 0,
    use_global_qualification: false, qualification_event: 'paid_call_purchased_coins', min_call_seconds: 60, qualification_window_days: 30,
    claim_window_hours: 24, minimum_beneficiary_account_age_days: 0, min_purchase_coins: null, min_purchased_coins_spent: null,
    fraud_checks_enabled: true, max_lifetime_referrals: null, max_daily_referrals: null, max_network_signups_per_day: 5,
    manual_review_threshold_per_day: null, hold_all_for_review: false, signup_bonus_enabled: false, signup_bonus: null,
    batches: [], expenses: [], activated_at: null, archived_at: null, created_at: created, updated_at: created,
  };
}

/** Tea Cup (active, with batches, expenses and referrals) and an Influencer draft. */
export function seedCampaigns(beneficiary: Party, influencer: Party, joiners: Party[]): { store: CampaignStore; referrals: ReferralDetail[] } {
  const day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
  const tea = base('c0000000-0000-4000-8000-000000000001', 'Tea Cup QR – Chennai', 'tea-cup-chennai', 'TEACUPCHEN7K3Q', day(20));
  Object.assign(tea, {
    status: 'active', activated_at: day(19), reward_recipient_mode: 'designated_account', beneficiary_user_id: beneficiary.user_id,
    beneficiary: { ...beneficiary, is_active: true }, referrer_reward_enabled: true, referrer_reward_coins: 100,
    friend_reward_enabled: true, friend_reward_coins: 50, max_lifetime_referrals: 10_000,
    batches: [
      { id: 'b0000000-0000-4000-8000-000000000001', name: 'Chennai batch 1', utm_content: 'chennai-batch-1', distribution_location: 'T Nagar tea stalls', quantity_distributed: 5000, notes: null, created_at: day(19), link: null },
      { id: 'b0000000-0000-4000-8000-000000000002', name: 'Chennai batch 2', utm_content: 'chennai-batch-2', distribution_location: 'Adyar', quantity_distributed: 3000, notes: null, created_at: day(10), link: null },
    ],
    expenses: [
      { id: 'e0000000-0000-4000-8000-000000000001', amount: '12500.00', incurred_on: day(19).slice(0, 10), category: 'printing', description: '8,000 printed tea cups', voided_at: null, void_reason: null, created_at: day(19) },
    ],
  });
  relink(tea);
  const infl = base('c0000000-0000-4000-8000-000000000002', 'Influencer – Priya', 'influencer-priya', 'PRIYA-EMO', day(3));
  Object.assign(infl, {
    campaign_type: 'influencer', utm_source: 'influencer', utm_medium: 'social', reward_recipient_mode: 'beneficiary_account',
    beneficiary_user_id: influencer.user_id, beneficiary: { ...influencer, is_active: true }, referrer_reward_enabled: true,
    referrer_reward_coins: 250, friend_reward_enabled: true, friend_reward_coins: 75, qualification_event: 'paid_call', min_call_seconds: 30,
  });
  relink(infl);

  const statuses: ReferralDetail['status'][] = ['rewarded', 'registered', 'qualified', 'rewarded', 'expired', 'registered'];
  const referrals: ReferralDetail[] = joiners.slice(0, 6).map((u, i) => {
    const status = statuses[i]!;
    const created = day(15 - i);
    const flagged = status === 'qualified';
    const rewarded = status === 'rewarded' ? day(14 - i) : null;
    return {
      id: `r1000000-0000-4000-8000-00000000000${i + 1}`, kind: 'campaign', referral_code: tea.referral_code!, status,
      referrer: beneficiary, referred: u, campaign_id: tea.id, campaign_name: tea.name, campaign_batch_id: tea.batches[i % 2]!.id,
      snapshot_referrer_coins: 100, snapshot_friend_coins: 50, snapshot_qualification_event: 'paid_call_purchased_coins',
      rules_snapshot: { version: 1, source: 'campaign', referrer_coins: 100, friend_coins: 50, qualification_event: 'paid_call_purchased_coins' },
      attribution_source: 'install_referrer', attribution_campaign: tea.utm_campaign, flagged, flag_reasons: flagged ? ['network_limit'] : [],
      created_at: created, qualified_at: status === 'qualified' || rewarded ? day(14 - i) : null, rewarded_at: rewarded, rejected_at: null,
      rejection_reason: null, expired_at: status === 'expired' ? day(1) : null, referrer_coins: rewarded ? 100 : 0, referred_coins: rewarded ? 50 : 0,
      rewards: rewarded
        ? [
            { user_id: beneficiary.user_id, reward_type: 'referrer', coins: 100, status: 'credited', wallet_transaction_id: crypto.randomUUID(), created_at: rewarded },
            { user_id: u.user_id, reward_type: 'referred', coins: 50, status: 'credited', wallet_transaction_id: crypto.randomUUID(), created_at: rewarded },
          ]
        : [],
      events: [{ event_type: 'registration_completed', channel: null, created_at: created }],
      reviewed_by_admin_id: null, reviewed_at: null,
    };
  });

  const events: Schemas['CampaignEvent'][] = [];
  const places = [
    { country: 'IN', region: 'Tamil Nadu', city: 'Chennai' },
    { country: 'IN', region: 'Kerala', city: 'Kochi' },
    { country: 'IN', region: 'Karnataka', city: 'Bengaluru' },
    { country: 'AE', region: 'Dubai', city: 'Dubai' },
  ];
  const sources = ['direct', 'instagram', 'whatsapp', 'other_website'] as const;
  for (let i = 0; i < 40; i++) {
    const batch = tea.batches[i % 2]!;
    const click = i % 4 !== 0;
    const source = sources[i % sources.length]!;
    events.push({
      id: crypto.randomUUID(), event_type: click ? 'link_opened' : 'first_open', referral_code: tea.referral_code, referral_id: null,
      user_id: null, batch_id: batch.id, utm_source: 'qr_code', utm_medium: 'qr', utm_campaign: tea.utm_campaign, utm_content: batch.utm_content,
      ...(click
        ? { click_source: source, referrer_host: source === 'other_website' ? 'teablog.in' : null, device: i % 3 === 0 ? 'ios' : 'android', ...places[i % places.length]! }
        : {}),
      created_at: day(18 - (i % 18)),
    });
  }
  events.sort((a, b) => b.created_at.localeCompare(a.created_at));
  return { store: { campaigns: [tea, infl], events }, referrals };
}

type Auth = (request: StrictRequest<DefaultBodyType>, permission?: Permission) => { error: Response; admin?: undefined } | { admin: Admin; error?: undefined };
type Audit = (adminId: string, action: string, targetType: string, targetId: string | null, before: object | null, after: object | null) => void;

const C = '*/api/v1/admin/marketing/campaigns';
const err = (status: number, message: string) => HttpResponse.json({ detail: message }, { status });

export function campaignHandlers(store: CampaignStore, referrals: () => ReferralDetail[], users: () => Party[], auth: Auth, audit: Audit) {
  const find = (id: unknown) => store.campaigns.find((c) => c.id === id);
  const codeTaken = (code: string) => store.campaigns.some((c) => c.code_history.some((h) => h.code === code));
  const codeProblem = (raw: string, campaign?: Campaign) => {
    const code = raw.trim().toUpperCase();
    if (!code) return 'missing';
    if (!CODE_RE.test(code)) return 'format';
    if (USER_CODE_RE.test(code)) return 'looks_like_user_code';
    if (campaign && campaign.referral_code === code) return 'same_as_current';
    return codeTaken(code) ? 'taken' : null;
  };
  const brief = (id: string | null) => {
    if (!id) return null;
    const u = users().find((x) => x.user_id === id);
    return u ? { ...u, is_active: true } : { user_id: id, name: null, email: null, is_active: false };
  };
  const listItem = (c: Campaign) => {
    const refs = referrals().filter((r) => r.campaign_id === c.id);
    return {
      id: c.id, name: c.name, slug: c.slug, campaign_type: c.campaign_type, status: c.status, referral_code: c.referral_code,
      accepting_referrals: c.accepting_referrals, starts_at: c.starts_at, ends_at: c.ends_at,
      referrer_reward_coins: c.referrer_reward_enabled ? c.referrer_reward_coins : 0, friend_reward_coins: c.friend_reward_enabled ? c.friend_reward_coins : 0,
      clicks: store.events.filter((e) => e.referral_code && c.code_history.some((h) => h.code === e.referral_code) && e.event_type === 'link_opened').length,
      first_opens: store.events.filter((e) => c.code_history.some((h) => h.code === e.referral_code) && e.event_type === 'first_open').length,
      registrations: refs.length, qualified_referrals: refs.filter((r) => r.status === 'qualified' || r.status === 'rewarded').length,
      pending_reviews: refs.filter((r) => r.status === 'qualified' && r.flagged).length,
      reward_coins_distributed: refs.reduce((t, r) => t + r.referrer_coins + r.referred_coins, 0), created_at: c.created_at,
    };
  };
  const invalid = (reason: string) => err(422, `Invalid campaign settings: ${reason}`);
  const validate = (c: Campaign, strict: boolean) => {
    if (c.starts_at && c.ends_at && c.ends_at <= c.starts_at) return 'ends_at must be after starts_at';
    if (c.referrer_reward_enabled && c.referrer_reward_coins <= 0) return 'referrer reward coins must be positive';
    if (c.friend_reward_enabled && c.friend_reward_coins <= 0) return 'friend reward coins must be positive';
    if (c.reward_recipient_mode !== 'none' && strict && !c.beneficiary_user_id) return 'choose the account that receives the referrer reward';
    return null;
  };
  const applyBonus = (c: Campaign, values: Record<string, unknown> | undefined) => {
    if (values) {
      const current = c.signup_bonus;
      c.signup_bonus = {
        id: current?.id ?? crypto.randomUUID(), campaign_code: c.referral_code, paying: false,
        bonus_coins: (values.bonus_coins as number) ?? current?.bonus_coins ?? 0, validity_days: (values.validity_days as number) ?? current?.validity_days ?? 30,
        max_recipients: 'max_recipients' in values ? (values.max_recipients as number | null) : (current?.max_recipients ?? null),
        max_total_coins: 'max_total_coins' in values ? (values.max_total_coins as number | null) : (current?.max_total_coins ?? null),
        min_app_version: current?.min_app_version ?? null, description: current?.description ?? `${c.name} welcome bonus`,
        notification_message: current?.notification_message ?? 'You received {coins} bonus coins.', recipients_count: current?.recipients_count ?? 0,
        coins_distributed: current?.coins_distributed ?? 0,
      };
    }
    if (c.signup_bonus) c.signup_bonus.paying = c.signup_bonus_enabled && c.status === 'active';
  };

  return [
    http.get(`${C}/code-availability`, ({ request }) => {
      const r = auth(request, 'marketing.read');
      if (r.error) return r.error;
      const url = new URL(request.url);
      const code = url.searchParams.get('code') ?? '';
      const problem = codeProblem(code, find(url.searchParams.get('campaign_id')));
      return HttpResponse.json({ code: code.trim().toUpperCase(), available: problem === null, reason: problem });
    }),
    http.get(C, ({ request }) => {
      const r = auth(request, 'marketing.read');
      if (r.error) return r.error;
      const p = new URL(request.url).searchParams;
      const page = Number(p.get('page') ?? 1);
      const limit = Number(p.get('limit') ?? 25);
      const status = p.get('status');
      const type = p.get('campaign_type');
      const q = p.get('search')?.trim().toLowerCase();
      let rows = store.campaigns.filter((c) => (status ? c.status === status : c.status !== 'archived'));
      if (type) rows = rows.filter((c) => c.campaign_type === type);
      if (q) rows = rows.filter((c) => c.name.toLowerCase().includes(q) || c.slug.includes(q) || c.referral_code?.toLowerCase() === q);
      rows = [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at));
      return HttpResponse.json({ items: rows.slice((page - 1) * limit, page * limit).map(listItem), total: rows.length, page, limit });
    }),
    http.post(C, async ({ request }) => {
      const r = auth(request, 'marketing.manage');
      if (r.error) return r.error;
      const body = (await request.json()) as Record<string, unknown>;
      const slug = String(body.slug ?? '');
      if (store.campaigns.some((c) => c.slug === slug)) return err(409, 'Another campaign already uses this slug.');
      let code = typeof body.referral_code === 'string' ? body.referral_code.trim().toUpperCase() : '';
      if (code) {
        const problem = codeProblem(code);
        if (problem) return err(problem === 'taken' ? 409 : 422, `This campaign code cannot be used (${problem}).`);
      } else {
        do code = `${slug.replace(/[^a-z0-9]/g, '').toUpperCase().slice(0, 10)}${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
        while (codeTaken(code) || USER_CODE_RE.test(code));
      }
      const now = new Date().toISOString();
      const c = base(crypto.randomUUID(), String(body.name), slug, code, now);
      const { signup_bonus: bonus, referral_code: _code, slug: _slug, ...rest } = body;
      Object.assign(c, rest);
      const [src, med] = DEFAULT_UTM[c.campaign_type] ?? DEFAULT_UTM.other!;
      c.utm_source ||= src;
      c.utm_medium ||= med;
      c.utm_campaign ||= slug;
      c.beneficiary = brief(c.beneficiary_user_id);
      const problem = validate(c, false);
      if (problem) return invalid(problem);
      applyBonus(c, bonus as Record<string, unknown> | undefined);
      relink(c);
      store.campaigns.push(c);
      audit(r.admin.id, 'marketing.campaign.create', 'marketing_campaign', c.id, null, { name: c.name, code });
      return HttpResponse.json(c, { status: 201 });
    }),
    http.get(`${C}/:id`, ({ request, params }) => {
      const r = auth(request, 'marketing.read');
      if (r.error) return r.error;
      const c = find(params.id);
      return c ? HttpResponse.json(c) : err(404, 'Marketing campaign not found.');
    }),
    http.patch(`${C}/:id`, async ({ request, params }) => {
      const r = auth(request, 'marketing.manage');
      if (r.error) return r.error;
      const c = find(params.id);
      if (!c) return err(404, 'Marketing campaign not found.');
      if (c.status === 'archived') return err(409, 'Archived campaigns cannot be changed.');
      const body = (await request.json()) as Record<string, unknown>;
      if ('slug' in body && body.slug !== c.slug && c.status !== 'draft') return err(409, 'Invalid campaign settings: the slug can change only in draft');
      const before = { ...c };
      const { signup_bonus: bonus, ...rest } = body;
      const next = { ...c, ...rest } as Campaign;
      if (next.reward_recipient_mode === 'none') next.referrer_reward_enabled = false;
      const problem = validate(next, c.status === 'active');
      if (problem) return invalid(problem);
      Object.assign(c, next);
      c.beneficiary = brief(c.beneficiary_user_id);
      applyBonus(c, bonus as Record<string, unknown> | undefined);
      relink(c);
      audit(r.admin.id, 'marketing.campaign.update', 'marketing_campaign', c.id, { friend_reward_coins: before.friend_reward_coins }, rest);
      return HttpResponse.json(c);
    }),
    ...(['activate', 'pause', 'complete', 'archive'] as const).map((action) =>
      http.post(`${C}/:id/${action}`, ({ request, params }) => {
        const r = auth(request, 'marketing.manage');
        if (r.error) return r.error;
        const c = find(params.id);
        if (!c) return err(404, 'Marketing campaign not found.');
        const [from, to] = TRANSITIONS[action]!;
        if (!from.includes(c.status)) return err(409, `This action is not allowed now: cannot ${action} a ${c.status} campaign`);
        if (to === 'active') {
          const problem = validate(c, true);
          if (problem) return invalid(problem);
          c.activated_at ||= new Date().toISOString();
        }
        if (to === 'archived') c.archived_at = new Date().toISOString();
        const before = c.status;
        c.status = to;
        applyBonus(c, undefined);
        relink(c);
        audit(r.admin.id, `marketing.campaign.${action}`, 'marketing_campaign', c.id, { status: before }, { status: to });
        return HttpResponse.json(c);
      }),
    ),
    http.post(`${C}/:id/code`, async ({ request, params }) => {
      const r = auth(request, 'marketing.manage');
      if (r.error) return r.error;
      const c = find(params.id);
      if (!c) return err(404, 'Marketing campaign not found.');
      if (!c.code_change_allowed) return err(409, 'Pause the campaign before changing its code.');
      const body = (await request.json()) as { referral_code?: string };
      let code = body.referral_code?.trim().toUpperCase() ?? '';
      if (code) {
        const problem = codeProblem(code, c);
        if (problem) return err(problem === 'taken' || problem === 'same_as_current' ? 409 : 422, `This campaign code cannot be used (${problem}).`);
      } else {
        do code = `${c.slug.replace(/[^a-z0-9]/g, '').toUpperCase().slice(0, 10)}${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
        while (codeTaken(code) || USER_CODE_RE.test(code));
      }
      const now = new Date().toISOString();
      const old = c.referral_code;
      c.code_history = [{ code, is_active: true, created_at: now, retired_at: null }, ...c.code_history.map((h) => (h.is_active ? { ...h, is_active: false, retired_at: now } : h))];
      c.referral_code = code;
      relink(c);
      audit(r.admin.id, 'marketing.campaign.code_change', 'marketing_campaign', c.id, { referral_code: old }, { referral_code: code });
      return HttpResponse.json(c);
    }),
    http.post(`${C}/:id/batches`, async ({ request, params }) => {
      const r = auth(request, 'marketing.manage');
      if (r.error) return r.error;
      const c = find(params.id);
      if (!c) return err(404, 'Marketing campaign not found.');
      if (c.status === 'archived') return err(409, 'Archived campaigns cannot be changed.');
      const body = (await request.json()) as Schemas['BatchCreate'];
      if (c.batches.some((b) => b.utm_content.toLowerCase() === body.utm_content.toLowerCase())) return err(409, 'This campaign already has a batch with this utm_content.');
      const batch = {
        id: crypto.randomUUID(), name: body.name, utm_content: body.utm_content, distribution_location: body.distribution_location ?? null,
        quantity_distributed: body.quantity_distributed ?? null, notes: body.notes ?? null, created_at: new Date().toISOString(),
        link: c.referral_code ? linkFor(c, c.referral_code, body.utm_content) : null,
      };
      c.batches.push(batch);
      audit(r.admin.id, 'marketing.campaign.batch_create', 'marketing_campaign_batch', batch.id, null, body);
      return HttpResponse.json(batch, { status: 201 });
    }),
    http.patch(`${C}/:id/batches/:batchId`, async ({ request, params }) => {
      const r = auth(request, 'marketing.manage');
      if (r.error) return r.error;
      const c = find(params.id);
      const batch = c?.batches.find((b) => b.id === params.batchId);
      if (!c || !batch) return err(404, 'Batch not found.');
      const body = (await request.json()) as Schemas['BatchUpdate'];
      Object.assign(batch, body);
      audit(r.admin.id, 'marketing.campaign.batch_update', 'marketing_campaign_batch', batch.id, null, body);
      return HttpResponse.json(batch);
    }),
    http.post(`${C}/:id/expenses`, async ({ request, params }) => {
      const r = auth(request, 'marketing.manage');
      if (r.error) return r.error;
      const c = find(params.id);
      if (!c) return err(404, 'Marketing campaign not found.');
      const body = (await request.json()) as Schemas['ExpenseCreate'];
      const expense = {
        id: crypto.randomUUID(), amount: Number(body.amount).toFixed(2), incurred_on: body.incurred_on, category: body.category ?? null,
        description: body.description, voided_at: null, void_reason: null, created_at: new Date().toISOString(),
      };
      c.expenses.unshift(expense);
      audit(r.admin.id, 'marketing.campaign.expense_create', 'marketing_campaign_expense', expense.id, null, body);
      return HttpResponse.json(expense, { status: 201 });
    }),
    http.post(`${C}/:id/expenses/:expenseId/void`, async ({ request, params }) => {
      const r = auth(request, 'marketing.manage');
      if (r.error) return r.error;
      const expense = find(params.id)?.expenses.find((x) => x.id === params.expenseId);
      if (!expense) return err(404, 'Expense not found.');
      if (expense.voided_at) return err(409, 'This expense has already been voided.');
      const body = (await request.json()) as { reason: string };
      Object.assign(expense, { voided_at: new Date().toISOString(), void_reason: body.reason });
      audit(r.admin.id, 'marketing.campaign.expense_void', 'marketing_campaign_expense', expense.id, null, body);
      return HttpResponse.json(expense);
    }),
    http.get(`${C}/:id/analytics`, ({ request, params }) => {
      const r = auth(request, 'marketing.read');
      if (r.error) return r.error;
      const c = find(params.id);
      if (!c) return err(404, 'Marketing campaign not found.');
      const p = new URL(request.url).searchParams;
      const from = p.get('date_from') ? Date.parse(p.get('date_from')!) : 0;
      const ev = store.events.filter((e) => c.code_history.some((h) => h.code === e.referral_code) && Date.parse(e.created_at) >= from);
      const refs = referrals().filter((x) => x.campaign_id === c.id && Date.parse(x.created_at) >= from);
      const clicks = ev.filter((e) => e.event_type === 'link_opened');
      const opens = ev.filter((e) => e.event_type === 'first_open');
      const qualified = refs.filter((x) => x.status === 'qualified' || x.status === 'rewarded').length;
      const rc = refs.reduce((t, x) => t + x.referrer_coins, 0);
      const fc = refs.reduce((t, x) => t + x.referred_coins, 0);
      const expenses = c.expenses.filter((x) => !x.voided_at).reduce((t, x) => t + Number(x.amount), 0);
      const paying = refs.filter((x) => x.status !== 'registered' && x.status !== 'expired').length;
      const revenue = paying * 199;
      const payouts = paying * 60;
      const days = new Map<string, { date: string; link_clicks: number; first_opens: number; registrations: number }>();
      const point = (d: string) => days.get(d) ?? days.set(d, { date: d, link_clicks: 0, first_opens: 0, registrations: 0 }).get(d)!;
      for (const e of clicks) point(e.created_at.slice(0, 10)).link_clicks += 1;
      for (const e of opens) point(e.created_at.slice(0, 10)).first_opens += 1;
      for (const x of refs) point(x.created_at.slice(0, 10)).registrations += 1;
      const group = p.get('group_by');
      const clickKey = (e: Schemas['CampaignEvent']): string | null =>
        group === 'city' ? (e.city ? [e.city, e.region ?? '', e.country ?? ''].join('|') : null)
          : ((e as Record<string, unknown>)[group ?? ''] as string | null | undefined) ?? null;
      const clickRows = () => {
        const counts = new Map<string | null, number>();
        for (const e of clicks) counts.set(clickKey(e), (counts.get(clickKey(e)) ?? 0) + 1);
        return [...counts].sort((a, b) => b[1] - a[1]).map(([key, n]) => ({
          key, label: key?.replaceAll('|', ', ') ?? '(unknown)', link_clicks: n, unique_clicks_estimated: Math.round(n * 0.8),
          first_opens: 0, registrations: 0, paying_users: 0, gross_purchase_revenue: '0.00', qualified_referrals: 0,
        }));
      };
      const breakdown = group && ['click_source', 'device', 'country', 'city'].includes(group) ? clickRows() : group
        ? (group === 'batch' ? c.batches.map((b) => ({ key: b.id, label: b.name })) : [{ key: 'qr_code', label: 'qr_code' }]).map(({ key, label }) => {
            const inBatch = (batchId: string | null | undefined) => group !== 'batch' || batchId === key;
            const br = refs.filter((x) => inBatch(x.campaign_batch_id));
            return {
              key, label, link_clicks: clicks.filter((e) => inBatch(e.batch_id)).length, unique_clicks_estimated: Math.round(clicks.filter((e) => inBatch(e.batch_id)).length * 0.8),
              first_opens: opens.filter((e) => inBatch(e.batch_id)).length, registrations: br.length,
              paying_users: br.filter((x) => x.status !== 'registered' && x.status !== 'expired').length,
              gross_purchase_revenue: (br.filter((x) => x.status !== 'registered' && x.status !== 'expired').length * 199).toFixed(2),
              qualified_referrals: br.filter((x) => x.status === 'qualified' || x.status === 'rewarded').length,
            };
          })
        : null;
      const net = revenue - payouts - expenses;
      return HttpResponse.json({
        campaign_id: c.id, date_from: p.get('date_from'), date_to: p.get('date_to'),
        observed: {
          link_clicks: clicks.length, first_opens: opens.length, registrations: refs.length, referrals_accepted: refs.length,
          first_purchases: paying, paying_users: paying, purchases: paying, paid_calls: paying * 2, users_with_paid_call: paying,
          qualified_referrals: qualified, pending_reviews: refs.filter((x) => x.status === 'qualified' && x.flagged).length,
          approved_referrals: refs.filter((x) => x.status === 'rewarded').length, rejected_referrals: refs.filter((x) => x.status === 'rejected').length,
          expired_referrals: refs.filter((x) => x.status === 'expired').length, in_progress_referrals: refs.filter((x) => x.status === 'registered').length,
          referrer_coins_distributed: rc, friend_coins_distributed: fc, signup_bonus_coins_distributed: 0, total_coins_distributed: rc + fc,
          gross_purchase_revenue: revenue.toFixed(2), campaign_expenses: expenses.toFixed(2),
        },
        estimated: {
          unique_clicks: Math.round(clicks.length * 0.8), attributable_host_payouts: payouts.toFixed(2), net_contribution: net.toFixed(2),
          roi: expenses > 0 ? (net / expenses).toFixed(4) : null,
        },
        funnel: [
          { step: 'link_clicks', count: clicks.length }, { step: 'first_opens', count: opens.length }, { step: 'registrations', count: refs.length },
          { step: 'first_purchases', count: paying }, { step: 'paid_calls', count: paying }, { step: 'qualified_referrals', count: qualified },
        ],
        daily: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)),
        breakdown,
        definitions: {
          link_clicks: 'Opens of the campaign link recorded by the link service. A Play Store redirect is a click, not an install.',
          unique_clicks: 'Estimated: distinct visitors per day by a salted hash of network and browser.',
        },
      });
    }),
    http.get(`${C}/:id/events`, ({ request, params }) => {
      const r = auth(request, 'marketing.read');
      if (r.error) return r.error;
      const c = find(params.id);
      if (!c) return err(404, 'Marketing campaign not found.');
      const p = new URL(request.url).searchParams;
      const page = Number(p.get('page') ?? 1);
      const limit = Number(p.get('limit') ?? 50);
      const type = p.get('event_type');
      const rows = store.events.filter((e) => c.code_history.some((h) => h.code === e.referral_code) && (!type || e.event_type === type));
      return HttpResponse.json({ items: rows.slice((page - 1) * limit, page * limit), total: rows.length, page, limit });
    }),
    http.get(`${C}/:id/referrals`, ({ request, params }) => {
      const a = auth(request, 'marketing.read');
      if (a.error) return a.error;
      const b = auth(request, 'referrals.read');
      if (b.error) return b.error;
      const p = new URL(request.url).searchParams;
      const page = Number(p.get('page') ?? 1);
      const limit = Number(p.get('limit') ?? 25);
      const status = p.get('status');
      const flagged = p.get('flagged');
      const rows = referrals().filter(
        (x) => x.campaign_id === params.id && (!status || x.status === status) && (!flagged || x.flagged === (flagged === 'true')),
      );
      return HttpResponse.json({
        items: rows.slice((page - 1) * limit, page * limit).map(({ rewards: _r, events: _e, reviewed_by_admin_id: _a, reviewed_at: _t, rules_snapshot: _s, ...item }) => item),
        total: rows.length, page, limit,
      });
    }),
    http.get(`${C}/:id/export.csv`, ({ request, params }) => {
      const r = auth(request, 'marketing.read');
      if (r.error) return r.error;
      const c = find(params.id);
      if (!c) return err(404, 'Marketing campaign not found.');
      const rows = referrals().filter((x) => x.campaign_id === c.id);
      audit(r.admin.id, 'marketing.campaign.export', 'marketing_campaign', c.id, null, { rows: rows.length });
      const csv = ['user_id,registered_at,outcome,referral_status', ...rows.map((x) => [x.referred.user_id, x.created_at, 'referred', x.status].join(','))].join('\n');
      return new HttpResponse(csv, { headers: { 'Content-Type': 'text/csv' } });
    }),
  ];
}
