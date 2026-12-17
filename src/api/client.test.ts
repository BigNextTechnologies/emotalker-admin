import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { apiFetch } from './client';
import { getAccessToken, getRefreshToken, onSessionEvent, setTokens } from './session';
import { toApiError } from './errors';
import { db, server } from '@/mocks/server';

function signIn() {
  const admin = db.admins[0]!;
  const pair = db.issue(admin.id);
  setTokens(pair);
  return { admin, pair };
}

function countRefreshes() {
  let n = 0;
  server.events.on('request:start', ({ request }) => {
    if (request.url.endsWith('/auth/refresh')) n += 1;
  });
  return () => n;
}

describe('apiFetch auth', () => {
  it('sends the bearer token and Accept-Language', async () => {
    signIn();
    let headers: Headers | undefined;
    server.events.on('request:start', ({ request }) => {
      if (request.url.endsWith('/auth/me')) headers = request.headers;
    });
    await apiFetch('/api/v1/admin/auth/me');
    expect(headers?.get('Authorization')).toMatch(/^Bearer mock-access-/);
    expect(headers?.get('Accept-Language')).toBe('en');
  });

  it('on 401 refreshes once, stores the rotated refresh token and retries', async () => {
    const { pair, admin } = signIn();
    db.expireAccessTokens();
    const refreshes = countRefreshes();

    const me = await apiFetch<{ id: string }>('/api/v1/admin/auth/me');

    expect(me.id).toBe(admin.id);
    expect(refreshes()).toBe(1);
    expect(getRefreshToken()).not.toBe(pair.refresh_token);
    expect(db.refresh.has(pair.refresh_token)).toBe(false); // old one is dead
    expect(db.refresh.has(getRefreshToken()!)).toBe(true);
  });

  it('parallel 401s share a single refresh (rotation would otherwise log the admin out)', async () => {
    signIn();
    db.expireAccessTokens();
    const refreshes = countRefreshes();

    const results = await Promise.all([
      apiFetch('/api/v1/admin/auth/me'),
      apiFetch('/api/v1/admin/admins'),
      apiFetch('/api/v1/admin/audit-logs'),
      apiFetch('/api/v1/admin/users'),
    ]);

    expect(results).toHaveLength(4);
    expect(refreshes()).toBe(1);
    expect(getAccessToken()).toBeTruthy();
  });

  it('when refresh fails, clears the session and emits expired', async () => {
    signIn();
    db.expireAccessTokens();
    db.refresh.clear(); // refresh token revoked server-side
    const events: string[] = [];
    onSessionEvent((e) => events.push(e.type));

    await expect(apiFetch('/api/v1/admin/auth/me')).rejects.toMatchObject({ status: 401 });
    expect(events).toContain('expired');
    expect(getAccessToken()).toBeNull();
    expect(getRefreshToken()).toBeNull();
  });

  it('does not refresh-and-retry when retryOn401 is false', async () => {
    signIn();
    db.expireAccessTokens();
    const refreshes = countRefreshes();
    await expect(apiFetch('/api/v1/admin/auth/me', { retryOn401: false })).rejects.toMatchObject({ status: 401 });
    expect(refreshes()).toBe(0);
  });

  it('maps network failures to status 0', async () => {
    signIn();
    server.use(http.get('*/api/v1/admin/admins', () => HttpResponse.error()));
    await expect(apiFetch('/api/v1/admin/admins')).rejects.toMatchObject({ status: 0 });
  });

  it('refreshes proactively about 60 s before expiry', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const { pair } = signIn();
      const refreshes = countRefreshes();
      await vi.advanceTimersByTimeAsync((pair.expires_in - 61) * 1000);
      expect(refreshes()).toBe(0);
      await vi.advanceTimersByTimeAsync(2000);
      await vi.waitFor(() => expect(refreshes()).toBe(1));
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('toApiError', () => {
  it('reads a string detail', () => {
    const e = toApiError(409, { detail: 'User is already deleted.' });
    expect(e.message).toBe('User is already deleted.');
    expect(e.isConflict).toBe(true);
  });

  it('maps a 422 detail array onto field names', () => {
    const e = toApiError(422, {
      detail: [
        { loc: ['body', 'reason'], msg: 'String should have at least 1 character' },
        { loc: ['query', 'limit'], msg: 'Input should be less than or equal to 100' },
      ],
    });
    expect(e.fieldErrors).toEqual({ reason: 'String should have at least 1 character', limit: 'Input should be less than or equal to 100' });
    expect(e.message).toBe('String should have at least 1 character');
  });

  it('falls back to the envelope message and keeps Retry-After', () => {
    const e = toApiError(429, { success: false, message: 'Slow down' }, '30');
    expect(e.message).toBe('Slow down');
    expect(e.retryAfterSeconds).toBe(30);
  });
});
