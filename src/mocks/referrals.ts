import { http, HttpResponse, type DefaultBodyType, type StrictRequest } from 'msw';
import type { ReferralDetail, ReferralSettings } from '@/api/referrals';
import type { Permission } from '@/auth/permissions';
import type { UserDetail } from '@/api/users';

const A = '*/api/v1/admin/referrals';

export interface MockReferralStore {
  settings: ReferralSettings;
  items: ReferralDetail[];
}

export function seedReferrals(users: Pick<UserDetail, 'id' | 'name' | 'email'>[]): MockReferralStore {
  const statuses: ReferralDetail['status'][] = ['rewarded', 'registered', 'qualified', 'rewarded', 'expired', 'rejected', 'registered', 'rewarded'];
  const now = Date.now();
  const items = statuses.map((status, i): ReferralDetail => {
    const referrer = users[i % 3]!;
    const referred = users[10 + i]!;
    const created = new Date(now - (i + 1) * 86_400_000).toISOString();
    const rewarded = status === 'rewarded';
    const flagged = status === 'qualified';
    return {
      id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
      referral_code: `CODE${String(i % 3).padStart(6, '0')}`,
      status,
      referrer: { user_id: referrer.id, name: referrer.name, email: referrer.email },
      referred: { user_id: referred.id, name: referred.name, email: referred.email },
      attribution_source: i % 2 ? 'manual' : 'install_referrer',
      attribution_campaign: null,
      flagged,
      flag_reasons: flagged ? ['ip_velocity'] : [],
      created_at: created,
      qualified_at: rewarded || flagged ? created : null,
      rewarded_at: rewarded ? created : null,
      rejected_at: status === 'rejected' ? created : null,
      rejection_reason: status === 'rejected' ? 'duplicate_device' : null,
      expired_at: status === 'expired' ? created : null,
      referrer_coins: rewarded ? 100 : 0,
      referred_coins: rewarded ? 50 : 0,
      rewards: rewarded
        ? [
            { user_id: referrer.id, reward_type: 'referrer', coins: 100, status: 'credited', wallet_transaction_id: crypto.randomUUID(), created_at: created },
            { user_id: referred.id, reward_type: 'referred', coins: 50, status: 'credited', wallet_transaction_id: crypto.randomUUID(), created_at: created },
          ]
        : [],
      events: [{ event_type: 'registration_completed', channel: null, created_at: created }],
      reviewed_by_admin_id: null,
      reviewed_at: null,
    };
  });
  return {
    settings: {
      enabled: true,
      referrer_reward_coins: 100,
      referred_user_reward_coins: 50,
      max_referrals_per_user: 50,
      minimum_account_age_days: 0,
      qualification_event: 'paid_call_purchased_coins',
      min_call_seconds: 60,
      claim_window_hours: 24,
      qualification_window_days: 30,
      campaign_start_at: null,
      campaign_end_at: null,
      max_attributions_per_ip_per_day: 5,
      max_referrals_per_referrer_per_day: 10,
      updated_at: new Date(now - 3_600_000).toISOString(),
    },
    items,
  };
}

type Auth = (request: StrictRequest<DefaultBodyType>, permission?: Permission) => { error: Response; admin?: undefined } | { admin: { id: string }; error?: undefined };
type Audit = (adminId: string, action: string, targetType: string, targetId: string | null, before: object | null, after: object | null) => void;

const detail = (status: number, message: string) => HttpResponse.json({ detail: message }, { status });

function list({ items }: MockReferralStore, url: URL) {
  const p = url.searchParams;
  const search = p.get('search')?.trim().toLowerCase();
  return items.filter((r) => {
    if (p.get('status') && r.status !== p.get('status')) return false;
    if (p.get('source') && r.attribution_source !== p.get('source')) return false;
    if (p.get('flagged') && String(r.flagged) !== p.get('flagged')) return false;
    if (search) {
      const hay = [r.referral_code, r.id, r.referrer.name, r.referrer.email, r.referred.name, r.referred.email].map((v) => (v ?? '').toLowerCase());
      if (!hay.some((v) => v.includes(search))) return false;
    }
    return true;
  });
}

function summary({ rewards: _rewards, events: _events, reviewed_by_admin_id: _r, reviewed_at: _a, ...item }: ReferralDetail) {
  return item;
}

export function referralHandlers(store: MockReferralStore, auth: Auth, audit: Audit) {
  return [
    http.get(`${A}/settings`, ({ request }) => {
      const r = auth(request, 'referrals.read');
      return r.error ?? HttpResponse.json(store.settings);
    }),
    http.patch(`${A}/settings`, async ({ request }) => {
      const r = auth(request, 'referrals.manage');
      if (r.error) return r.error;
      const body = (await request.json()) as Partial<ReferralSettings>;
      if (body.referrer_reward_coins !== undefined && body.referrer_reward_coins < 1) {
        return HttpResponse.json({ detail: [{ type: 'value_error', loc: ['body', 'referrer_reward_coins'], msg: 'Input should be greater than or equal to 1' }] }, { status: 422 });
      }
      const before = { ...store.settings };
      Object.assign(store.settings, body, { updated_at: new Date().toISOString() });
      audit(r.admin.id, 'referrals.settings.update', 'referral_settings', null, before, store.settings);
      return HttpResponse.json(store.settings);
    }),
    http.get(`${A}/stats`, ({ request }) => {
      const r = auth(request, 'referrals.read');
      if (r.error) return r.error;
      const count = (s: string) => store.items.filter((x) => x.status === s).length;
      const rewarded = count('rewarded');
      return HttpResponse.json({
        date_from: new Date(Date.now() - 30 * 86_400_000).toISOString(),
        date_to: new Date().toISOString(),
        funnel: {
          links_created: 40, links_shared: 95, links_opened: 310, installs_attributed: 4,
          registrations: store.items.length, qualified: rewarded + count('qualified'), rewarded,
          rejected: count('rejected'), expired: count('expired'),
          held_for_review: store.items.filter((x) => x.status === 'qualified' && x.flagged).length,
          coins_awarded: store.items.reduce((t, x) => t + x.referrer_coins + x.referred_coins, 0),
          registration_to_reward_rate: rewarded / store.items.length,
        },
        daily: [{ date: '2026-12-20', links_opened: 12, registrations: 2, rewarded: 1 }],
        top_referrers: [{ user_id: store.items[0]!.referrer.user_id, name: store.items[0]!.referrer.name, referrals: 3, rewarded: 2, coins_earned: 200 }],
      });
    }),
    http.get(`${A}/export.csv`, ({ request }) => {
      const r = auth(request, 'referrals.read');
      if (r.error) return r.error;
      const rows = list(store, new URL(request.url));
      audit(r.admin.id, 'referrals.export', 'referral_export', null, null, {});
      const csv = ['id,referral_code,status', ...rows.map((x) => `${x.id},${x.referral_code},${x.status}`)].join('\n') + '\n';
      return new HttpResponse(csv, { headers: { 'Content-Type': 'text/csv' } });
    }),
    http.get(A, ({ request }) => {
      const r = auth(request, 'referrals.read');
      if (r.error) return r.error;
      const url = new URL(request.url);
      const page = Number(url.searchParams.get('page') ?? 1);
      const limit = Number(url.searchParams.get('limit') ?? 25);
      const rows = list(store, url);
      return HttpResponse.json({ items: rows.slice((page - 1) * limit, page * limit).map(summary), total: rows.length, page, limit });
    }),
    http.get(`${A}/:id`, ({ request, params }) => {
      const r = auth(request, 'referrals.read');
      if (r.error) return r.error;
      const item = store.items.find((x) => x.id === params.id);
      return item ? HttpResponse.json(item) : detail(404, 'Referral not found.');
    }),
    http.post(`${A}/:id/approve`, ({ request, params }) => {
      const r = auth(request, 'referrals.manage');
      if (r.error) return r.error;
      const item = store.items.find((x) => x.id === params.id);
      if (!item) return detail(404, 'Referral not found.');
      if (item.status !== 'qualified') return detail(409, 'Only referrals that qualified and are awaiting review can be approved.');
      const now = new Date().toISOString();
      Object.assign(item, {
        status: 'rewarded', rewarded_at: now, reviewed_at: now, reviewed_by_admin_id: r.admin.id,
        referrer_coins: store.settings.referrer_reward_coins, referred_coins: store.settings.referred_user_reward_coins,
        rewards: [
          { user_id: item.referrer.user_id, reward_type: 'referrer', coins: store.settings.referrer_reward_coins, status: 'credited', wallet_transaction_id: crypto.randomUUID(), created_at: now },
          { user_id: item.referred.user_id, reward_type: 'referred', coins: store.settings.referred_user_reward_coins, status: 'credited', wallet_transaction_id: crypto.randomUUID(), created_at: now },
        ],
      });
      audit(r.admin.id, 'referrals.approve', 'referral', item.id, { status: 'qualified' }, { status: 'rewarded' });
      return HttpResponse.json(item);
    }),
    http.post(`${A}/:id/reject`, async ({ request, params }) => {
      const r = auth(request, 'referrals.manage');
      if (r.error) return r.error;
      const { reason = '' } = (await request.json()) as { reason?: string };
      if (reason.trim().length < 3) {
        return HttpResponse.json({ detail: [{ type: 'value_error', loc: ['body', 'reason'], msg: 'String should have at least 3 characters' }] }, { status: 422 });
      }
      const item = store.items.find((x) => x.id === params.id);
      if (!item) return detail(404, 'Referral not found.');
      if (!['pending', 'registered', 'qualified'].includes(item.status)) return detail(409, 'This referral was already rewarded, rejected or expired.');
      const now = new Date().toISOString();
      const before = item.status;
      Object.assign(item, { status: 'rejected', rejected_at: now, rejection_reason: reason.trim(), reviewed_at: now, reviewed_by_admin_id: r.admin.id });
      audit(r.admin.id, 'referrals.reject', 'referral', item.id, { status: before }, { status: 'rejected' });
      return HttpResponse.json(item);
    }),
  ];
}
