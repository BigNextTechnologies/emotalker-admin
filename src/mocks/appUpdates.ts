import { http, HttpResponse, type DefaultBodyType, type StrictRequest } from 'msw';
import type { Permission } from '@/auth/permissions';
import type { Schemas } from '@/api/types';

type Item = Schemas['AppVersionPolicyItem'];
type Write = Schemas['AppVersionPolicyWrite'];

const PLAY = 'https://play.google.com/store/apps/details?id=io.bignext.emotalker';

export const SEEDED_UPDATE_POLICIES: Item[] = [
  {
    platform: 'android',
    latest_version: '1.0.0',
    latest_build: 97,
    min_supported_version: '1.0.0',
    min_supported_build: 80,
    force_update: false,
    update_enabled: true,
    store_url: PLAY,
    release_title: 'Smoother calls',
    release_notes: 'Clearer audio and faster call connect.',
    updated_at: '2026-12-26T10:30:00Z',
    updated_by_admin_name: 'Mock Admin',
  },
  {
    platform: 'ios',
    latest_version: '1.0.0',
    latest_build: 1,
    min_supported_version: '1.0.0',
    min_supported_build: 0,
    force_update: false,
    update_enabled: false,
    store_url: null,
    release_title: null,
    release_notes: null,
    updated_at: '2026-12-26T10:30:00Z',
    updated_by_admin_name: null,
  },
];

export function appUpdateHandlers(A: string, auth: (r: StrictRequest<DefaultBodyType>, p: Permission) => { error?: Response }) {
  const policies = SEEDED_UPDATE_POLICIES.map((p) => ({ ...p }));
  return [
    http.get(`${A}/app-versions`, ({ request }) => {
      const r = auth(request, 'app_updates.read');
      return r.error ?? HttpResponse.json({ success: true, message: 'ok', data: policies });
    }),
    http.put(`${A}/app-versions/:platform`, async ({ request, params }) => {
      const r = auth(request, 'app_updates.write');
      if (r.error) return r.error;
      const index = policies.findIndex((p) => p.platform === params.platform);
      if (index < 0) return HttpResponse.json({ detail: 'Unknown platform' }, { status: 422 });
      const body = (await request.json()) as Write;
      policies[index] = { ...policies[index]!, ...body, updated_at: new Date().toISOString(), updated_by_admin_name: 'Mock Admin' };
      return HttpResponse.json({ success: true, message: 'Update policy saved', data: policies[index] });
    }),
  ];
}
