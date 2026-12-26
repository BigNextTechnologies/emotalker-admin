import { http, HttpResponse, type DefaultBodyType, type StrictRequest } from 'msw';
import { hasPermission, type Permission } from '@/auth/permissions';
import type { MockDb } from './db';
import { mockPanPdf, samplePdf } from './data';
import { campaignHandlers } from './campaigns';
import { seedCallDiagnostics } from './callDiagnostics';
import { notificationHandlers } from './notifications';
import { popupHandlers } from './popups';
import { appUpdateHandlers } from './appUpdates';

const A = '*/api/v1/admin';

const detail = (status: number, message: string) => HttpResponse.json({ detail: message }, { status });
const unprocessable = (field: string, msg: string) =>
  HttpResponse.json({ detail: [{ type: 'value_error', loc: ['body', field], msg }] }, { status: 422 });

function paginate<T>(items: T[], page: number, limit: number) {
  const total = items.length;
  const pages = Math.ceil(total / limit);
  return {
    items: items.slice((page - 1) * limit, page * limit),
    pagination: { page, limit, total, total_pages: pages, has_next: page < pages, has_previous: page > 1 },
  };
}

function listItem(u: MockDb['users'][number]) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone,
    status: u.status,
    preferred_language: u.preferred_language,
    created_at: u.created_at,
    has_wallet_balance: u.has_wallet_balance,
  };
}

export function createHandlers(db: MockDb) {
  function auth(request: StrictRequest<DefaultBodyType>, permission?: Permission) {
    const token = request.headers.get('Authorization')?.replace(/^Bearer /, '') ?? '';
    const adminId = db.access.get(token);
    const admin = db.admins.find((a) => a.id === adminId);
    if (!admin) return { error: detail(401, 'Not authenticated') };
    if (!admin.is_active) return { error: detail(403, 'Account inactive') };
    if (permission && !hasPermission(admin.role, permission)) return { error: detail(403, 'Not authorised') };
    return { admin };
  }
  function audit(adminId: string, action: string, targetType: string, targetId: string | null, before: object | null, after: object | null) {
    db.audit.unshift({
      id: crypto.randomUUID(),
      admin_id: adminId,
      action,
      target_type: targetType,
      target_id: targetId,
      before_json: before as Record<string, unknown> | null,
      after_json: after as Record<string, unknown> | null,
      ip_address: '127.0.0.1',
      created_at: new Date().toISOString(),
    });
  }
  function filterUsers(url: URL) {
    const p = url.searchParams;
    let items = [...db.users];
    const s = p.get('search')?.toLowerCase();
    if (s) items = items.filter((u) => u.id === s || [u.name, u.email, u.phone].some((v) => v?.toLowerCase().includes(s)));
    const status = p.get('status');
    if (status) items = items.filter((u) => u.status === status);
    const lang = p.get('language');
    if (lang) items = items.filter((u) => u.preferred_language === lang);
    const from = p.get('signup_from');
    if (from) items = items.filter((u) => u.created_at.slice(0, 10) >= from);
    const to = p.get('signup_to');
    if (to) items = items.filter((u) => u.created_at.slice(0, 10) <= to);
    const wallet = p.get('has_wallet_balance');
    if (wallet) items = items.filter((u) => u.has_wallet_balance === (wallet === 'true'));
    const key = (p.get('sort_by') ?? 'created_at') as 'created_at' | 'name' | 'email';
    const dir = p.get('sort_order') === 'asc' ? 1 : -1;
    items.sort((a, b) => String(a[key] ?? '').localeCompare(String(b[key] ?? '')) * dir);
    return items;
  }
  function filterReferrals(url: URL) {
    const p = url.searchParams;
    let rows = [...db.referrals];
    const status = p.get('status');
    if (status) rows = rows.filter((x) => x.status === status);
    const flagged = p.get('flagged');
    if (flagged) rows = rows.filter((x) => x.flagged === (flagged === 'true'));
    const source = p.get('source');
    if (source) rows = rows.filter((x) => x.attribution_source === source);
    const kind = p.get('kind');
    if (kind) rows = rows.filter((x) => x.kind === kind);
    const campaignId = p.get('campaign_id');
    if (campaignId) rows = rows.filter((x) => x.campaign_id === campaignId);
    const q = p.get('search')?.trim().toLowerCase();
    if (q) {
      rows = rows.filter((x) =>
        [x.id, x.referral_code, x.referrer?.user_id, x.referred.user_id, x.referrer?.name, x.referrer?.email, x.referred.name, x.referred.email].some((v) => v?.toLowerCase().includes(q)),
      );
    }
    const sort = (p.get('sort_by') ?? 'created_at') as 'created_at' | 'qualified_at' | 'rewarded_at';
    const dir = p.get('sort_order') === 'asc' ? 1 : -1;
    return rows.sort((a, b) => dir * (a[sort] ?? '').localeCompare(b[sort] ?? ''));
  }
  const findUser = (id: string | readonly string[] | undefined) => db.users.find((u) => u.id === id);
  const money = (paise: number) => ({ paise, inr: (paise / 100).toFixed(2) });
  function pageOf<T>(items: T[], page: number, size: number) {
    return {
      success: true,
      data: items.slice((page - 1) * size, page * size),
      pagination: { page, page_size: size, total: items.length, total_pages: Math.ceil(items.length / size) },
    };
  }
  /** Same balance rules as the backend's earnings_balance. */
  function hostRow(h: MockDb['hosts'][number]) {
    const user = findUser(h.user_id)!;
    const now = Date.now();
    const counted = h.earnings.filter((e) => !e.reversed);
    const earned = counted.reduce((t, e) => t + e.amount_paise, 0);
    const matured = counted.filter((e) => Date.parse(e.available_at) <= now).reduce((t, e) => t + e.amount_paise, 0);
    const mine = db.payouts.filter((x) => x.host_id === h.host_id);
    const paid = mine.filter((x) => x.status === 'PAID').reduce((t, x) => t + x.amount_paise, 0);
    const open = mine.filter((x) => x.status === 'PENDING_APPROVAL' || x.status === 'PROCESSING').reduce((t, x) => t + x.amount_paise, 0);
    return {
      host_id: h.host_id,
      user_id: h.user_id,
      display_name: h.display_name,
      name: user.name,
      email: user.email,
      total_earned: money(earned),
      on_hold: money(earned - matured),
      available: money(Math.max(0, matured - paid - open)),
      in_payout: money(open),
      withdrawn: money(paid),
      last_earned_at: h.earnings.reduce<string | null>((m, e) => (m && m > e.created_at ? m : e.created_at), null),
    };
  }

  return [
    ...notificationHandlers(A, auth),
    ...popupHandlers(A, auth),
    ...appUpdateHandlers(A, auth),
    ...campaignHandlers(db.marketingCampaigns, () => db.referrals, () => db.users.map((u) => ({ user_id: u.id, name: u.name, email: u.email })), auth, audit),

    // ---- auth
    http.post(`${A}/auth/login`, async ({ request }) => {
      const body = (await request.json()) as { email?: string; password?: string };
      const admin = db.admins.find((a) => a.email === body.email);
      if (!admin || !admin.is_active || admin.password !== body.password) return detail(401, 'Invalid admin credentials');
      admin.last_login_at = new Date().toISOString();
      return HttpResponse.json(db.issue(admin.id));
    }),
    http.post(`${A}/auth/refresh`, async ({ request }) => {
      const { refresh_token } = (await request.json()) as { refresh_token: string };
      const adminId = db.refresh.get(refresh_token);
      if (!adminId) return detail(401, 'Invalid admin refresh token');
      db.refresh.delete(refresh_token);
      return HttpResponse.json(db.issue(adminId));
    }),
    http.post(`${A}/auth/logout`, async ({ request }) => {
      const { refresh_token } = (await request.json()) as { refresh_token: string };
      if (!db.refresh.delete(refresh_token)) return detail(401, 'Invalid admin refresh token');
      return HttpResponse.json({ message: 'Logged out' });
    }),
    http.get(`${A}/auth/me`, ({ request }) => {
      const r = auth(request);
      if (r.error) return r.error;
      const { password: _p, ...pub } = r.admin;
      return HttpResponse.json(pub);
    }),

    // ---- admins
    http.get(`${A}/admins`, ({ request }) => {
      const r = auth(request, 'admins.read');
      if (r.error) return r.error;
      return HttpResponse.json(db.admins.map(({ password: _p, ...a }) => a).sort((a, b) => a.email.localeCompare(b.email)));
    }),
    http.post(`${A}/admins`, async ({ request }) => {
      const r = auth(request, 'admins.create');
      if (r.error) return r.error;
      const b = (await request.json()) as { email: string; name: string; password: string; role: string };
      if (b.password.length < 8) return unprocessable('password', 'String should have at least 8 characters');
      if (db.admins.some((a) => a.email === b.email)) return detail(409, 'Admin email already exists');
      const admin = { id: crypto.randomUUID(), email: b.email, name: b.name, role: b.role, is_active: true, last_login_at: null, password: b.password };
      db.admins.push(admin);
      audit(r.admin.id, 'admin.create', 'admin', admin.id, null, { email: b.email, role: b.role });
      const { password: _p, ...pub } = admin;
      return HttpResponse.json(pub, { status: 201 });
    }),
    http.patch(`${A}/admins/:id`, async ({ request, params }) => {
      const r = auth(request, 'admins.update');
      if (r.error) return r.error;
      const admin = db.admins.find((a) => a.id === params.id);
      if (!admin) return detail(404, 'Admin not found');
      const b = (await request.json()) as { role?: string; is_active?: boolean };
      const before = { role: admin.role, is_active: admin.is_active };
      if (b.role) admin.role = b.role;
      if (b.is_active !== undefined) admin.is_active = b.is_active;
      audit(r.admin.id, 'admin.update', 'admin', admin.id, before, { role: admin.role, is_active: admin.is_active });
      const { password: _p, ...pub } = admin;
      return HttpResponse.json(pub);
    }),
    http.post(`${A}/admins/:id/password-reset`, async ({ request, params }) => {
      const r = auth(request, 'admins.reset_password');
      if (r.error) return r.error;
      const admin = db.admins.find((a) => a.id === params.id);
      if (!admin) return detail(404, 'Admin not found');
      admin.password = ((await request.json()) as { password: string }).password;
      return HttpResponse.json({ message: 'Password reset' });
    }),
    http.get(`${A}/audit-logs`, ({ request }) => {
      const r = auth(request, 'audit_logs.read');
      if (r.error) return r.error;
      const p = new URL(request.url).searchParams;
      let items = db.audit;
      for (const k of ['admin_id', 'action', 'target_type', 'target_id'] as const) {
        const v = p.get(k);
        if (v) items = items.filter((e) => e[k] === v);
      }
      const from = p.get('date_from');
      if (from) items = items.filter((e) => Date.parse(e.created_at) >= Date.parse(from));
      const to = p.get('date_to');
      if (to) items = items.filter((e) => Date.parse(e.created_at) <= Date.parse(to));
      return HttpResponse.json(items);
    }),

    // ---- users
    http.get(`${A}/users/export`, ({ request }) => {
      const r = auth(request, 'users.read');
      if (r.error) return r.error;
      const rows = filterUsers(new URL(request.url)).map((u) => [u.id, u.name, u.email, u.phone ?? '', u.status, u.preferred_language, u.created_at, u.has_wallet_balance].join(','));
      return new HttpResponse(['id,name,email,phone,status,preferred_language,created_at,has_wallet_balance', ...rows].join('\n'), { headers: { 'Content-Type': 'text/csv' } });
    }),
    http.get(`${A}/users`, ({ request }) => {
      const r = auth(request, 'users.read');
      if (r.error) return r.error;
      const url = new URL(request.url);
      const page = Number(url.searchParams.get('page') ?? 1);
      const limit = Number(url.searchParams.get('limit') ?? 20);
      return HttpResponse.json({ success: true, message: 'Users retrieved successfully', data: paginate(filterUsers(url).map(listItem), page, limit) });
    }),
    http.get(`${A}/users/:id`, ({ request, params }) => {
      const r = auth(request, 'users.read');
      if (r.error) return r.error;
      const u = findUser(params.id);
      if (!u) return detail(404, 'User not found.');
      return HttpResponse.json({ success: true, message: 'User retrieved successfully', data: u });
    }),
    http.get(`${A}/users/:id/calls`, ({ request, params }) => {
      const r = auth(request, 'users.read');
      if (r.error) return r.error;
      const p = new URL(request.url).searchParams;
      return HttpResponse.json({ success: true, message: 'ok', data: paginate(db.calls(String(params.id)), Number(p.get('page') ?? 1), Number(p.get('limit') ?? 20)) });
    }),
    http.get(`${A}/calls/:callId/diagnostics`, ({ request, params }) => {
      const r = auth(request, 'call_logs.read');
      if (r.error) return r.error;
      return HttpResponse.json({ success: true, message: 'ok', data: seedCallDiagnostics(String(params.callId), 'b0000000-0000-4000-8000-000000000002') });
    }),
    http.get(`${A}/users/:id/transactions`, ({ request }) => {
      const r = auth(request, 'users.read');
      if (r.error) return r.error;
      const p = new URL(request.url).searchParams;
      return HttpResponse.json({ success: true, message: 'ok', data: paginate(db.transactions(), Number(p.get('page') ?? 1), Number(p.get('limit') ?? 20)) });
    }),
    http.patch(`${A}/users/:id`, async ({ request, params }) => {
      const r = auth(request, 'users.update');
      if (r.error) return r.error;
      const u = findUser(params.id);
      if (!u) return detail(404, 'User not found.');
      if (u.status === 'deleted') return detail(409, 'Deleted users cannot be edited.');
      const b = (await request.json()) as { name?: string; language?: string; status?: 'active' | 'inactive' };
      if (b.name !== undefined && !b.name.trim()) return unprocessable('name', 'name cannot be blank');
      const before = { name: u.name, status: u.status };
      if (b.name) u.name = b.name;
      if (b.language) u.preferred_language = b.language;
      if (b.status) u.status = b.status;
      audit(r.admin.id, 'user.update', 'user', u.id, before, { name: u.name, status: u.status });
      return HttpResponse.json({ success: true, message: 'User updated.', data: listItem(u) });
    }),
    http.post(`${A}/users/:id/block`, async ({ request, params }) => {
      const r = auth(request, 'users.block');
      if (r.error) return r.error;
      const u = findUser(params.id);
      if (!u) return detail(404, 'User not found.');
      if (u.status === 'deleted') return detail(409, 'Deleted users cannot be blocked.');
      const { reason } = (await request.json()) as { reason?: string };
      if (!reason?.trim()) return unprocessable('reason', 'A non-empty block reason is required.');
      audit(r.admin.id, 'user.block', 'user', u.id, { status: u.status }, { status: 'blocked', reason });
      u.status = 'blocked';
      return HttpResponse.json({ success: true, message: 'User blocked; existing sessions were revoked.', data: listItem(u) });
    }),
    http.post(`${A}/users/:id/unblock`, ({ request, params }) => {
      const r = auth(request, 'users.block');
      if (r.error) return r.error;
      const u = findUser(params.id);
      if (!u) return detail(404, 'User not found.');
      if (u.status !== 'blocked') return detail(409, 'User is not blocked.');
      u.status = 'active';
      audit(r.admin.id, 'user.unblock', 'user', u.id, { status: 'blocked' }, { status: 'active' });
      return HttpResponse.json({ success: true, message: 'User unblocked. A fresh login is required.', data: listItem(u) });
    }),
    http.delete(`${A}/users/:id`, ({ request, params }) => {
      const r = auth(request, 'users.delete');
      if (r.error) return r.error;
      const u = findUser(params.id);
      if (!u) return detail(404, 'User not found.');
      if (u.status === 'deleted') return detail(409, 'User is already deleted.');
      Object.assign(u, { status: 'deleted', name: 'Deleted user', email: `deleted+${u.id}@invalid.talkbee`, phone: null });
      audit(r.admin.id, 'user.delete', 'user', u.id, { status: 'active' }, { status: 'deleted' });
      return HttpResponse.json({ success: true, message: 'User anonymised; financial and call records retained.' });
    }),

    // ---- KYC
    http.get(`${A}/kyc/users/:id/pan-document`, ({ request, params }) => {
      const r = auth(request, 'kyc_documents.read');
      if (r.error) return r.error;
      const u = findUser(params.id);
      if (!u || !db.kyc.get(u.id)?.has_pan_document) return detail(404, 'Not found');
      audit(r.admin.id, 'kyc.pan_document.download', 'pan_verification', u.id, null, { user_id: u.id });
      return new HttpResponse(mockPanPdf(u.name ?? ''), { headers: { 'Content-Type': 'application/pdf', 'Cache-Control': 'no-store' } });
    }),
    http.get(`${A}/kyc/users/:id`, ({ request, params }) => {
      const r = auth(request, 'kyc_documents.read');
      if (r.error) return r.error;
      const data = db.kyc.get(String(params.id)) ?? { pan: null, upi: null, pan_upi_name_match_result: 'UNAVAILABLE', kyc_status: 'NOT_STARTED', has_pan_document: false };
      audit(r.admin.id, 'kyc.summary.read', 'user', String(params.id), null, { kyc_status: data.kyc_status });
      return HttpResponse.json({ success: true, data });
    }),

    // ---- offers
    http.get(`${A}/offers/analytics`, ({ request }) => auth(request, 'offers.read').error ?? HttpResponse.json(db.analytics)),
    http.get(`${A}/offers/settings`, ({ request }) => auth(request, 'offers.read').error ?? HttpResponse.json(db.settings)),
    http.patch(`${A}/offers/settings`, async ({ request }) => {
      const r = auth(request, 'offers.manage');
      if (r.error) return r.error;
      const b = (await request.json()) as Record<string, unknown>;
      for (const [k, v] of Object.entries(b)) (db.settings as Record<string, unknown>)[k] = typeof v === 'number' && k.includes('percentage') ? v.toFixed(2) : v;
      return HttpResponse.json(db.settings);
    }),
    http.get(`${A}/offers/rules`, ({ request }) => auth(request, 'offers.read').error ?? HttpResponse.json(db.rules)),
    http.patch(`${A}/offers/rules/:key`, async ({ request, params }) => {
      const r = auth(request, 'offers.manage');
      if (r.error) return r.error;
      const rule = db.rules.find((x) => x.rule_key === params.key);
      if (!rule) return detail(404, 'Not found');
      const b = (await request.json()) as Record<string, unknown>;
      const { thresholds, clear_max_bonus_coins, clear_templates, ...rest } = b;
      Object.assign(rule, rest, { updated_at: new Date().toISOString() });
      if (thresholds) rule.thresholds = { ...rule.thresholds, ...(thresholds as object) };
      if (clear_max_bonus_coins) rule.max_bonus_coins = null;
      if (clear_templates) Object.assign(rule, { title_template: null, description_template: null });
      return HttpResponse.json(rule);
    }),
    http.get(`${A}/offers/campaigns`, ({ request }) => auth(request, 'offers.read').error ?? HttpResponse.json(db.campaigns)),
    http.patch(`${A}/offers/campaigns/:id`, async ({ request, params }) => {
      const r = auth(request, 'offers.manage');
      if (r.error) return r.error;
      const c = db.campaigns.find((x) => x.id === params.id);
      if (!c) return detail(404, 'Not found');
      c.is_active = ((await request.json()) as { is_active: boolean }).is_active;
      return HttpResponse.json(c);
    }),
    http.get(`${A}/offers/user-offers`, ({ request }) => {
      const r = auth(request, 'offers.read');
      if (r.error) return r.error;
      const items = db.users.slice(0, 8).map((u, i) => ({
        id: `00000000-0000-4000-8000-0000000000${String(i + 10)}`,
        user_id: u.id,
        promotional_offer_id: db.campaigns[i % db.campaigns.length]!.id,
        package_id: db.campaigns[0]!.package_id,
        target_rule: db.rules[i % db.rules.length]!.rule_key,
        offer_title: '100 bonus coins on the 500 pack',
        status: ['active', 'viewed', 'clicked', 'converted', 'expired'][i % 5]!,
        original_price: '199.00',
        discounted_price: i % 2 ? '149.00' : null,
        bonus_coins: 100,
        total_coins: 600,
        generated_at: new Date(Date.now() - i * 3_600_000).toISOString(),
        expires_at: new Date(Date.now() + 86_400_000).toISOString(),
        viewed_at: null,
        clicked_at: null,
        converted_at: null,
        dismissed_at: null,
        expired_at: null,
        purchase_id: null,
      }));
      return HttpResponse.json({ items, total: items.length, page: 1, limit: 20 });
    }),
    http.get(`${A}/offers/user-offers/:id/events`, ({ request }) =>
      auth(request, 'offers.read').error ??
      HttpResponse.json([
        { id: crypto.randomUUID(), event_type: 'generated', actor: 'system', details: { rule: 'low_balance' }, created_at: new Date(Date.now() - 7_200_000).toISOString() },
        { id: crypto.randomUUID(), event_type: 'viewed', actor: 'user', details: {}, created_at: new Date(Date.now() - 3_600_000).toISOString() },
      ]),
    ),
    http.get(`${A}/offers/users/:id/preview`, ({ request }) =>
      auth(request, 'offers.read').error ??
      HttpResponse.json({
        profile: { wallet_balance_coins: 40, calls_last_30_days: 6, days_since_last_purchase: 12, average_call_minutes: 7.5 },
        matching_rules: [{ rule_key: 'low_balance', package_id: db.campaigns[0]!.package_id, package_name: '500 coins', variant: 'bonus', reason: {} }],
      }),
    ),
    http.post(`${A}/offers/users/:id/generate`, ({ request }) =>
      auth(request, 'offers.manage').error ?? HttpResponse.json({ generated: false, skipped_reason: 'daily_cap_reached', matching_rules: ['low_balance'], offer: null }),
    ),

    // ---- reports (app-user admin token in the real backend today)
    http.get(`${A}/reports`, ({ request }) => {
      if (!db.reportsAcceptAdminTokens) return detail(403, 'Administrator access required.');
      const r = auth(request);
      if (r.error) return r.error;
      const p = new URL(request.url).searchParams;
      let items = db.reports;
      for (const k of ['status', 'reason'] as const) {
        const v = p.get(k);
        if (v) items = items.filter((x) => x[k] === v);
      }
      const ru = p.get('reported_user_id');
      if (ru) items = items.filter((x) => x.reported_user.id === ru);
      const page = Number(p.get('page') ?? 1);
      const limit = Number(p.get('limit') ?? 20);
      return HttpResponse.json({
        success: true,
        message: 'Reports retrieved successfully.',
        data: items.slice((page - 1) * limit, page * limit),
        pagination: { page, limit, total_count: items.length, total_pages: Math.ceil(items.length / limit) },
      });
    }),
    http.get(`${A}/reports/:id`, ({ request, params }) => {
      if (!db.reportsAcceptAdminTokens) return detail(403, 'Administrator access required.');
      const r = auth(request);
      if (r.error) return r.error;
      const rep = db.reports.find((x) => x.id === params.id);
      return rep ? HttpResponse.json({ success: true, message: 'ok', data: rep }) : detail(404, 'Report not found.');
    }),
    http.patch(`${A}/reports/:id`, async ({ request, params }) => {
      if (!db.reportsAcceptAdminTokens) return detail(403, 'Administrator access required.');
      const rep = db.reports.find((x) => x.id === params.id);
      if (!rep) return detail(404, 'Report not found.');
      Object.assign(rep, await request.json(), { reviewed_at: new Date().toISOString() });
      return HttpResponse.json({ success: true, message: 'Report updated successfully.', data: rep });
    }),
    http.post(`${A}/reports/:id/moderate`, async ({ request, params }) => {
      if (!db.reportsAcceptAdminTokens) return detail(403, 'Administrator access required.');
      const rep = db.reports.find((x) => x.id === params.id);
      if (!rep) return detail(404, 'Report not found.');
      if (rep.status === 'resolved' || rep.status === 'dismissed') return detail(409, 'Report is already closed.');
      const b = (await request.json()) as { action: string; reason: string; suspended_until: string | null };
      rep.status = b.action === 'dismiss' ? 'dismissed' : 'resolved';
      return HttpResponse.json({ success: true, message: 'Moderation action applied.', data: { id: crypto.randomUUID(), report_id: rep.id, admin_id: db.admins[0]!.id, reported_user_id: rep.reported_user.id, action: b.action, reason: b.reason, previous_status: 'pending', new_status: rep.status, new_suspended_until: b.suspended_until, created_at: new Date().toISOString() } });
    }),
    http.get(`${A}/reports/:id/actions`, () => {
      if (!db.reportsAcceptAdminTokens) return detail(403, 'Administrator access required.');
      return HttpResponse.json({ success: true, message: 'ok', data: [], pagination: { page: 1, limit: 20, total_count: 0, total_pages: 0 } });
    }),

    // ---- referrals (fixed paths before /:id)
    http.get(`${A}/referrals/settings`, ({ request }) => {
      const r = auth(request, 'referrals.read');
      if (r.error) return r.error;
      return HttpResponse.json(db.referralSettings);
    }),
    http.patch(`${A}/referrals/settings`, async ({ request }) => {
      const r = auth(request, 'referrals.manage');
      if (r.error) return r.error;
      const body = (await request.json()) as Record<string, unknown>;
      const nullable = ['max_referrals_per_user', 'campaign_start_at', 'campaign_end_at'];
      for (const [k, v] of Object.entries(body)) {
        if (!(k in db.referralSettings) || k === 'updated_at') return unprocessable(k, 'Extra inputs are not permitted');
        if (v === null && !nullable.includes(k)) return unprocessable(k, `${k} cannot be null`);
        if (k === 'referrer_reward_coins' && typeof v === 'number' && (v < 1 || v > 100000)) return unprocessable(k, 'Input should be less than or equal to 100000');
      }
      const next = { ...db.referralSettings, ...body };
      if (next.campaign_start_at && next.campaign_end_at && Date.parse(next.campaign_end_at) <= Date.parse(next.campaign_start_at)) {
        return detail(422, 'Invalid referral settings: campaign_end_at must be after campaign_start_at');
      }
      const before = { ...db.referralSettings };
      db.referralSettings = { ...next, updated_at: new Date().toISOString() } as typeof db.referralSettings;
      audit(r.admin.id, 'referrals.settings.update', 'referral_settings', null, before, db.referralSettings);
      return HttpResponse.json(db.referralSettings);
    }),
    http.get(`${A}/referrals/stats`, ({ request }) => {
      const r = auth(request, 'referrals.read');
      if (r.error) return r.error;
      const p = new URL(request.url).searchParams;
      const to = p.get('date_to') ? Date.parse(p.get('date_to')!) : Date.now();
      const from = p.get('date_from') ? Date.parse(p.get('date_from')!) : to - 30 * 86_400_000;
      const rows = db.referrals.filter((x) => Date.parse(x.created_at) >= from && Date.parse(x.created_at) < to);
      const count = (s: string) => rows.filter((x) => x.status === s).length;
      const rewarded = count('rewarded');
      const coins = rows.flatMap((x) => x.rewards).filter((w) => w.status === 'credited').reduce((t, w) => t + w.coins, 0);
      const days = new Map<string, { date: string; links_opened: number; registrations: number; rewarded: number }>();
      for (const x of rows) {
        const date = x.created_at.slice(0, 10);
        const d = days.get(date) ?? { date, links_opened: 0, registrations: 0, rewarded: 0 };
        d.links_opened += 3;
        d.registrations += 1;
        if (x.status === 'rewarded') d.rewarded += 1;
        days.set(date, d);
      }
      const top = new Map<string, { user_id: string; name: string | null; referrals: number; rewarded: number; coins_earned: number }>();
      for (const x of rows) {
        // Organic only, like the backend: a campaign beneficiary is not a "top referrer".
        if (x.kind !== 'organic' || !x.referrer) continue;
        const t = top.get(x.referrer.user_id) ?? { user_id: x.referrer.user_id, name: x.referrer.name, referrals: 0, rewarded: 0, coins_earned: 0 };
        t.referrals += 1;
        if (x.status === 'rewarded') t.rewarded += 1;
        t.coins_earned += x.referrer_coins;
        top.set(x.referrer.user_id, t);
      }
      return HttpResponse.json({
        date_from: new Date(from).toISOString(),
        date_to: new Date(to).toISOString(),
        funnel: {
          links_created: rows.length * 2, links_shared: rows.length * 2, links_opened: rows.length * 3, installs_attributed: rows.length,
          registrations: rows.length, qualified: count('qualified') + rewarded, rewarded, rejected: count('rejected'), expired: count('expired'),
          held_for_review: rows.filter((x) => x.status === 'qualified' && x.flagged).length, coins_awarded: coins,
          registration_to_reward_rate: rows.length ? rewarded / rows.length : 0,
        },
        daily: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)),
        top_referrers: [...top.values()].sort((a, b) => b.referrals - a.referrals).slice(0, 10),
      });
    }),
    http.get(`${A}/referrals/export.csv`, ({ request }) => {
      const r = auth(request, 'referrals.read');
      if (r.error) return r.error;
      const rows = filterReferrals(new URL(request.url));
      audit(r.admin.id, 'referrals.export', 'referral', null, null, { rows: rows.length });
      const csv = ['id,referral_code,status,referrer_email,referred_email,flagged', ...rows.map((x) => [x.id, x.referral_code, x.status, x.referrer?.email ?? '', x.referred.email, x.flagged].join(','))].join('\n');
      return new HttpResponse(csv, { headers: { 'Content-Type': 'text/csv', 'Content-Disposition': 'attachment; filename="emotalker-referrals.csv"' } });
    }),
    http.get(`${A}/referrals`, ({ request }) => {
      const r = auth(request, 'referrals.read');
      if (r.error) return r.error;
      const url = new URL(request.url);
      const page = Number(url.searchParams.get('page') ?? 1);
      const limit = Number(url.searchParams.get('limit') ?? 25);
      const rows = filterReferrals(url);
      return HttpResponse.json({ items: rows.slice((page - 1) * limit, page * limit).map(({ rewards: _r, events: _e, reviewed_by_admin_id: _a, reviewed_at: _t, ...item }) => item), total: rows.length, page, limit });
    }),
    http.get(`${A}/referrals/:id`, ({ request, params }) => {
      const r = auth(request, 'referrals.read');
      if (r.error) return r.error;
      const ref = db.referrals.find((x) => x.id === params.id);
      return ref ? HttpResponse.json(ref) : detail(404, 'Referral not found.');
    }),
    http.post(`${A}/referrals/:id/approve`, ({ request, params }) => {
      const r = auth(request, 'referrals.manage');
      if (r.error) return r.error;
      const ref = db.referrals.find((x) => x.id === params.id);
      if (!ref) return detail(404, 'Referral not found.');
      if (ref.status !== 'qualified') return detail(409, 'This referral is not awaiting approval.');
      const now = new Date().toISOString();
      const s = db.referralSettings;
      // Campaign referrals pay the amounts fixed at sign-up; organic ones use the live settings.
      const referrerCoins = ref.kind === 'campaign' ? (ref.snapshot_referrer_coins ?? 0) : s.referrer_reward_coins;
      const referredCoins = ref.kind === 'campaign' ? (ref.snapshot_friend_coins ?? 0) : s.referred_user_reward_coins;
      const credit = (user_id: string, reward_type: 'referrer' | 'referred', coins: number) =>
        ({ user_id, reward_type, coins, status: 'credited' as const, wallet_transaction_id: crypto.randomUUID(), created_at: now });
      Object.assign(ref, {
        status: 'rewarded', rewarded_at: now, reviewed_at: now, reviewed_by_admin_id: r.admin.id,
        referrer_coins: ref.referrer && referrerCoins > 0 ? referrerCoins : 0, referred_coins: referredCoins,
        rewards: [
          ...(ref.referrer && referrerCoins > 0 ? [credit(ref.referrer.user_id, 'referrer', referrerCoins)] : []),
          ...(referredCoins > 0 ? [credit(ref.referred.user_id, 'referred', referredCoins)] : []),
        ],
      });
      audit(r.admin.id, 'referrals.approve', 'referral', ref.id, { status: 'qualified' }, { status: 'rewarded' });
      return HttpResponse.json(ref);
    }),
    http.post(`${A}/referrals/:id/reject`, async ({ request, params }) => {
      const r = auth(request, 'referrals.manage');
      if (r.error) return r.error;
      const body = (await request.json()) as { reason?: string };
      const reason = body.reason?.trim() ?? '';
      if (reason.length < 3) return unprocessable('reason', 'String should have at least 3 characters');
      if (reason.length > 60) return unprocessable('reason', 'String should have at most 60 characters');
      const ref = db.referrals.find((x) => x.id === params.id);
      if (!ref) return detail(404, 'Referral not found.');
      if (!['pending', 'registered', 'qualified'].includes(ref.status)) return detail(409, 'This referral was already rewarded, rejected or expired.');
      const before = ref.status;
      const now = new Date().toISOString();
      Object.assign(ref, { status: 'rejected', rejected_at: now, rejection_reason: reason, reviewed_at: now, reviewed_by_admin_id: r.admin.id });
      audit(r.admin.id, 'referrals.reject', 'referral', ref.id, { status: before }, { status: 'rejected', reason });
      return HttpResponse.json(ref);
    }),

    // ---- invoices (read-only; PDF downloads are audited)
    http.get(`${A}/invoices`, ({ request }) => {
      const r = auth(request, 'invoices.read');
      if (r.error) return r.error;
      const p = new URL(request.url).searchParams;
      let items = db.invoices;
      const q = p.get('search')?.trim().toLowerCase();
      if (q) {
        items = items.filter((x) =>
          [x.id, x.user_id, x.purchase_id].includes(q) ||
          [x.invoice_number, x.payment_reference, x.user_email, x.user_name].some((v) => v?.toLowerCase().includes(q)),
        );
      }
      const userId = p.get('user_id');
      if (userId) items = items.filter((x) => x.user_id === userId);
      const status = p.get('status');
      if (status) items = items.filter((x) => x.status === status);
      const pdf = p.get('document_status');
      if (pdf) items = items.filter((x) => x.document_status === pdf);
      const from = p.get('date_from');
      if (from) items = items.filter((x) => Date.parse(x.issued_at ?? x.created_at) >= Date.parse(from));
      const to = p.get('date_to');
      if (to) items = items.filter((x) => Date.parse(x.issued_at ?? x.created_at) < Date.parse(to));
      const { data, pagination } = pageOf(items, Number(p.get('page') ?? 1), Number(p.get('page_size') ?? 20));
      return HttpResponse.json({ success: true, data: { items: data, pagination } });
    }),
    http.get(`${A}/invoices/:id/download`, ({ request, params }) => {
      const r = auth(request, 'invoices.read');
      if (r.error) return r.error;
      const invoice = db.invoices.find((x) => x.id === params.id);
      if (!invoice) return detail(404, 'Resource not found');
      if (invoice.status !== 'issued' || invoice.document_status !== 'ready') {
        return detail(409, 'The invoice PDF is still being generated. Please try again later.');
      }
      audit(r.admin.id, 'invoice.pdf.download', 'wallet_invoice', invoice.id, null, { invoice_number: invoice.invoice_number, user_id: invoice.user_id });
      return new HttpResponse(samplePdf(`TAX INVOICE ${invoice.invoice_number} - SAMPLE`), {
        headers: { 'Content-Type': 'application/pdf', 'Cache-Control': 'no-store' },
      });
    }),
    http.get(`${A}/invoices/:id`, ({ request, params }) => {
      const r = auth(request, 'invoices.read');
      if (r.error) return r.error;
      const invoice = db.invoices.find((x) => x.id === params.id);
      return invoice ? HttpResponse.json({ success: true, data: invoice }) : detail(404, 'Resource not found');
    }),

    // ---- payouts and host earnings
    http.get(`${A}/payouts`, ({ request }) => {
      const r = auth(request, 'payouts.read');
      if (r.error) return r.error;
      const p = new URL(request.url).searchParams;
      let items = db.payouts;
      const status = p.get('status');
      if (status) items = items.filter((x) => x.status === status);
      const hostId = p.get('host_id');
      if (hostId) items = items.filter((x) => x.host_id === hostId);
      return HttpResponse.json(pageOf(items, Number(p.get('page') ?? 1), Number(p.get('page_size') ?? 20)));
    }),
    http.get(`${A}/payouts/:id`, ({ request, params }) => {
      const r = auth(request, 'payouts.read');
      if (r.error) return r.error;
      const payout = db.payouts.find((x) => x.id === params.id);
      return payout ? HttpResponse.json({ success: true, data: payout }) : detail(404, 'Payout not found.');
    }),
    http.post(`${A}/payouts/:id/approve`, ({ request, params }) => {
      const r = auth(request, 'payouts.manage');
      if (r.error) return r.error;
      const payout = db.payouts.find((x) => x.id === params.id);
      if (!payout) return detail(404, 'Payout not found.');
      if (payout.status !== 'PENDING_APPROVAL') return detail(409, 'This payout is not awaiting approval.');
      const now = new Date().toISOString();
      Object.assign(payout, {
        status: 'PROCESSING', reviewed_at: now, processing_started_at: now, updated_at: now, last_checked_at: now,
        reviewed_by_admin_id: r.admin.id, cf_transfer_id: String(Date.now()).slice(-7), provider_status: 'PENDING', provider_status_code: 'SENT_TO_BANK',
      });
      audit(r.admin.id, 'payout.approve', 'host_payout', payout.id, { status: 'PENDING_APPROVAL' }, { status: 'PROCESSING' });
      return HttpResponse.json({ success: true, data: payout });
    }),
    http.post(`${A}/payouts/:id/reject`, async ({ request, params }) => {
      const r = auth(request, 'payouts.manage');
      if (r.error) return r.error;
      const body = (await request.json()) as { reason?: string };
      const reason = body.reason?.trim() ?? '';
      if (reason.length < 3) return unprocessable('reason', 'String should have at least 3 characters');
      const payout = db.payouts.find((x) => x.id === params.id);
      if (!payout) return detail(404, 'Payout not found.');
      if (payout.status !== 'PENDING_APPROVAL') return detail(409, 'This payout is not awaiting approval.');
      const now = new Date().toISOString();
      Object.assign(payout, { status: 'REJECTED', rejection_reason: reason, reviewed_at: now, updated_at: now, reviewed_by_admin_id: r.admin.id });
      audit(r.admin.id, 'payout.reject', 'host_payout', payout.id, { status: 'PENDING_APPROVAL' }, { status: 'REJECTED', reason });
      return HttpResponse.json({ success: true, data: payout });
    }),
    http.post(`${A}/payouts/:id/refresh`, ({ request, params }) => {
      const r = auth(request, 'payouts.manage');
      if (r.error) return r.error;
      const payout = db.payouts.find((x) => x.id === params.id);
      if (!payout) return detail(404, 'Payout not found.');
      const now = new Date().toISOString();
      if (payout.status === 'PROCESSING') {
        // The mock bank always settles on the first check.
        Object.assign(payout, { status: 'PAID', provider_status: 'SUCCESS', provider_status_code: 'COMPLETED', utr: `UTR${Date.now()}`.slice(0, 15), completed_at: now, updated_at: now });
      }
      payout.last_checked_at = now;
      return HttpResponse.json({ success: true, data: payout });
    }),
    http.get(`${A}/host-earnings`, ({ request }) => {
      const r = auth(request, 'payouts.read');
      if (r.error) return r.error;
      const p = new URL(request.url).searchParams;
      const search = p.get('search')?.toLowerCase().trim();
      let rows = db.hosts.map((h) => hostRow(h));
      if (search) rows = rows.filter((x) => x.user_id === search || [x.name, x.email, x.display_name].some((v) => v?.toLowerCase().includes(search)));
      const sort = (p.get('sort') ?? 'available') as 'available' | 'total_earned' | 'on_hold' | 'in_payout' | 'withdrawn' | 'last_earned_at';
      rows.sort((a, b) => (sort === 'last_earned_at' ? String(b.last_earned_at ?? '').localeCompare(String(a.last_earned_at ?? '')) : b[sort].paise - a[sort].paise));
      const sum = (k: 'total_earned' | 'on_hold' | 'available' | 'in_payout' | 'withdrawn') => money(rows.reduce((t, x) => t + x[k].paise, 0));
      const page = Number(p.get('page') ?? 1);
      const size = Number(p.get('page_size') ?? 20);
      const paged = pageOf(rows, page, size);
      return HttpResponse.json({
        success: true,
        data: {
          items: paged.data,
          totals: { hosts: rows.length, total_earned: sum('total_earned'), on_hold: sum('on_hold'), available: sum('available'), in_payout: sum('in_payout'), withdrawn: sum('withdrawn') },
          pagination: paged.pagination,
        },
      });
    }),
    http.get(`${A}/host-earnings/:userId`, ({ request, params }) => {
      const r = auth(request, 'payouts.read');
      if (r.error) return r.error;
      const h = db.hosts.find((x) => x.user_id === params.userId);
      if (!h) return detail(404, 'Not found');
      const row = hostRow(h);
      const kycStatus = db.kyc.get(h.user_id)?.kyc_status ?? 'NOT_STARTED';
      const open = db.payouts.find((x) => x.host_id === h.host_id && (x.status === 'PENDING_APPROVAL' || x.status === 'PROCESSING')) ?? null;
      const minimum = 50000;
      const blocked = kycStatus !== 'VERIFIED' ? 'KYC_REQUIRED' : open ? 'PAYOUT_IN_PROGRESS' : row.available.paise < minimum ? 'BELOW_MINIMUM' : null;
      return HttpResponse.json({
        success: true,
        data: {
          currency: 'INR',
          available_paise: row.available.paise, available_inr: row.available.inr,
          on_hold_paise: row.on_hold.paise, on_hold_inr: row.on_hold.inr,
          in_payout_paise: row.in_payout.paise, in_payout_inr: row.in_payout.inr,
          withdrawn_paise: row.withdrawn.paise, withdrawn_inr: row.withdrawn.inr,
          minimum_paise: minimum, minimum_inr: '500.00', maximum_paise: 10000000, maximum_inr: '100000.00',
          earnings_hold_days: 7,
          kyc_status: kycStatus,
          destination_vpa: kycStatus === 'VERIFIED' ? `${(h.display_name ?? 'host').slice(0, 2)}***@okaxis` : null,
          can_request: blocked === null,
          blocked_reason: blocked,
          open_payout: open,
          host_id: h.host_id, user_id: h.user_id, display_name: h.display_name, name: row.name, email: row.email,
          total_earned_paise: row.total_earned.paise, total_earned_inr: row.total_earned.inr,
          last_earned_at: row.last_earned_at,
        },
      });
    }),
    http.get(`${A}/host-earnings/:userId/entries`, ({ request, params }) => {
      const r = auth(request, 'payouts.read');
      if (r.error) return r.error;
      const h = db.hosts.find((x) => x.user_id === params.userId);
      if (!h) return detail(404, 'Not found');
      const p = new URL(request.url).searchParams;
      const now = Date.now();
      const items = [...h.earnings]
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map(({ reversed, ...e }) => ({ ...e, amount_inr: (e.amount_paise / 100).toFixed(2), state: reversed ? 'reversed' : Date.parse(e.available_at) <= now ? 'available' : 'on_hold' }));
      return HttpResponse.json(pageOf(items, Number(p.get('page') ?? 1), Number(p.get('page_size') ?? 20)));
    }),
  ];
}
