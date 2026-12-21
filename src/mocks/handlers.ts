import { http, HttpResponse, type DefaultBodyType, type StrictRequest } from 'msw';
import { hasPermission, type Permission } from '@/auth/permissions';
import type { MockDb } from './db';
import { mockPanPdf } from './data';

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
  const findUser = (id: string | readonly string[] | undefined) => db.users.find((u) => u.id === id);

  return [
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

    // ---- payouts (planned endpoints; mocks only)
    http.get(`${A}/payouts/flagged-hosts`, ({ request }) => auth(request, 'payouts.view').error ?? HttpResponse.json([])),
    http.get(`${A}/payouts`, ({ request }) => auth(request, 'payouts.view').error ?? HttpResponse.json({ items: [], page: 1, limit: 20, total: 0 })),
  ];
}
