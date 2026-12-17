import { apiFetch } from './client';
import type { Schemas } from './types';

export type AdminMe = Schemas['AdminPublic'];

export function login(body: Schemas['AdminLogin']) {
  return apiFetch<Schemas['TokenPair']>('/api/v1/admin/auth/login', { method: 'POST', body, auth: false });
}

export function logout(refreshToken: string) {
  return apiFetch<Schemas['MessageResponse']>('/api/v1/admin/auth/logout', {
    method: 'POST',
    body: { refresh_token: refreshToken } satisfies Schemas['AdminRefresh'],
    auth: false,
  });
}

export function getMe(signal?: AbortSignal) {
  return apiFetch<AdminMe>('/api/v1/admin/auth/me', { signal });
}
