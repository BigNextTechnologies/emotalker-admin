import { http, HttpResponse, type DefaultBodyType, type StrictRequest } from 'msw';
import type { Permission } from '@/auth/permissions';
import type { Schemas } from '@/api/types';

type Item = Schemas['AppPopupItem'];
type Write = Schemas['AppPopupWrite'];

function statusOf(p: Pick<Item, 'is_active' | 'starts_at' | 'ends_at'>): string {
  const now = Date.now();
  if (!p.is_active) return 'off';
  if (Date.parse(p.starts_at) > now) return 'scheduled';
  if (p.ends_at && Date.parse(p.ends_at) <= now) return 'ended';
  return 'live';
}

function toItem(id: string, body: Write, previous?: Item): Item {
  const now = new Date().toISOString();
  const base = {
    id,
    style: body.style ?? 'alert',
    kicker: body.kicker ?? null,
    title: body.title,
    message: body.message ?? null,
    highlight: body.highlight ?? null,
    image_url: body.image_url ?? null,
    button_label: body.button_label,
    link: body.link,
    show_countdown: body.show_countdown ?? false,
    audience: body.audience,
    platform: body.platform ?? 'all',
    target_user_id: body.user_id ?? null,
    frequency: body.frequency ?? 'once',
    priority: body.priority ?? 0,
    starts_at: body.starts_at ?? previous?.starts_at ?? now,
    ends_at: body.ends_at ?? null,
    is_active: body.is_active ?? true,
  };
  return {
    ...base,
    status: statusOf(base),
    seen_users: previous?.seen_users ?? 0,
    tapped_users: previous?.tapped_users ?? 0,
    created_by_admin_id: null,
    created_by_admin_name: 'Mock Admin',
    created_at: previous?.created_at ?? now,
    updated_at: now,
  };
}

export const SEEDED_POPUP = toItem('f0000000-0000-4000-8000-000000000001', {
  style: 'offer',
  title: 'Weekend coin deal',
  highlight: '1,200 coins',
  button_label: 'Buy now',
  link: '/coins',
  audience: 'callers',
  platform: 'all',
  priority: 0,
  frequency: 'daily',
  show_countdown: false,
  is_active: true,
});

export function popupHandlers(A: string, auth: (r: StrictRequest<DefaultBodyType>, p: Permission) => { error?: Response }) {
  const popups: Item[] = [{ ...SEEDED_POPUP, seen_users: 840, tapped_users: 112 }];
  const page = () => ({ items: popups, page: 1, limit: 20, total: popups.length, total_pages: 1 });
  return [
    http.get(`${A}/popups`, ({ request }) => {
      const r = auth(request, 'popups.read');
      return r.error ?? HttpResponse.json({ success: true, message: 'ok', data: page() });
    }),
    http.post(`${A}/popups`, async ({ request }) => {
      const r = auth(request, 'popups.write');
      if (r.error) return r.error;
      const item = toItem(`f0000000-0000-4000-8000-${String(popups.length + 1).padStart(12, '0')}`, (await request.json()) as Write);
      popups.unshift(item);
      return HttpResponse.json({ success: true, message: 'Popup saved', data: item }, { status: 201 });
    }),
    http.put(`${A}/popups/:id`, async ({ request, params }) => {
      const r = auth(request, 'popups.write');
      if (r.error) return r.error;
      const index = popups.findIndex((p) => p.id === params.id);
      if (index < 0) return HttpResponse.json({ detail: 'Popup not found' }, { status: 404 });
      popups[index] = toItem(String(params.id), (await request.json()) as Write, popups[index]);
      return HttpResponse.json({ success: true, message: 'Popup saved', data: popups[index] });
    }),
    http.delete(`${A}/popups/:id`, ({ request, params }) => {
      const r = auth(request, 'popups.write');
      if (r.error) return r.error;
      const index = popups.findIndex((p) => p.id === params.id);
      if (index < 0) return HttpResponse.json({ detail: 'Popup not found' }, { status: 404 });
      popups.splice(index, 1);
      return HttpResponse.json({ success: true, message: 'Popup deleted' });
    }),
  ];
}
