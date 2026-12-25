import { http, HttpResponse, type DefaultBodyType, type StrictRequest } from 'msw';
import type { Permission } from '@/auth/permissions';
import type { Schemas } from '@/api/types';

type Item = Schemas['PushBroadcastItem'];

const LINKS = [
  { path: '/dashboard', label: 'Home' },
  { path: '/coins', label: 'Buy coins' },
  { path: '/refer', label: 'Refer and earn' },
];

/** Every user has one phone; "nobody" ids have none. */
export const NO_PHONE_USER = 'b0000000-0000-4000-8000-0000000000ff';

function reach(body: { audience: string; platform?: string; user_id?: string | null }) {
  const table: Record<string, [number, number, number, number]> = {
    everyone: [900, 1000, 800, 200],
    hosts: [40, 45, 30, 15],
    callers: [860, 955, 770, 185],
    user: [1, 1, 1, 0],
  };
  const none: [number, number, number, number] = [0, 0, 0, 0];
  const row = body.audience === 'user' && body.user_id === NO_PHONE_USER ? none : (table[body.audience] ?? none);
  const [users, all, android, ios] = row;
  const devices = body.platform === 'android' ? android : body.platform === 'ios' ? ios : all;
  return {
    users,
    devices,
    android_devices: body.platform === 'ios' ? 0 : android,
    ios_devices: body.platform === 'android' ? 0 : ios,
  };
}

export function notificationHandlers(A: string, auth: (r: StrictRequest<DefaultBodyType>, p: Permission) => { error?: Response }) {
  const sent: Item[] = [];
  return [
    http.get(`${A}/notifications/links`, ({ request }) => {
      const r = auth(request, 'notifications.read');
      return r.error ?? HttpResponse.json({ success: true, message: 'ok', data: LINKS });
    }),
    http.post(`${A}/notifications/audience`, async ({ request }) => {
      const r = auth(request, 'notifications.send');
      if (r.error) return r.error;
      return HttpResponse.json({ success: true, message: 'ok', data: reach((await request.json()) as never) });
    }),
    http.get(`${A}/notifications`, ({ request }) => {
      const r = auth(request, 'notifications.read');
      if (r.error) return r.error;
      return HttpResponse.json({ success: true, message: 'ok', data: { items: sent, total: sent.length, page: 1, limit: 20, total_pages: 1 } });
    }),
    http.post(`${A}/notifications`, async ({ request }) => {
      const r = auth(request, 'notifications.send');
      if (r.error) return r.error;
      const body = (await request.json()) as Schemas['PushBroadcastCreate'];
      const count = reach(body);
      const item: Item = {
        id: `e0000000-0000-4000-8000-${String(sent.length + 1).padStart(12, '0')}`,
        title: body.title,
        body: body.body,
        link: body.link ?? null,
        audience: body.audience,
        platform: body.platform ?? 'all',
        target_user_id: body.user_id ?? null,
        status: 'sent',
        user_count: count.users,
        device_count: count.devices,
        sent_count: count.devices,
        failed_count: 0,
        dead_count: 0,
        error: null,
        created_by_admin_id: null,
        created_by_admin_name: 'Mock Admin',
        created_at: new Date().toISOString(),
        completed_at: new Date().toISOString(),
      };
      sent.unshift(item);
      return HttpResponse.json({ success: true, message: 'Notification is being sent', data: item }, { status: 201 });
    }),
  ];
}
