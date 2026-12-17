import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import * as authApi from '@/api/auth';
import type { AdminMe } from '@/api/auth';
import {
  clearSession,
  getRefreshToken,
  hasRefreshToken,
  onSessionEvent,
  refreshSession,
  setTokens,
} from '@/api/session';
import { isApiError } from '@/api/errors';
import { createTabChannel, type TabMessage } from './broadcast';
import { hasPermission, type Permission } from './permissions';

export const IDLE_TIMEOUT_MS = 30 * 60 * 1000;
const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'mousemove'] as const;

type Status = 'loading' | 'authenticated' | 'anonymous';

interface AuthContextValue {
  status: Status;
  me: AdminMe | null;
  login: (email: string, password: string) => Promise<void>;
  logout: (opts?: { reason?: 'manual' | 'idle' }) => Promise<void>;
  can: (permission: Permission) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children, idleTimeoutMs = IDLE_TIMEOUT_MS }: { children: ReactNode; idleTimeoutMs?: number }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<Status>(() => (hasRefreshToken() ? 'loading' : 'anonymous'));
  const [me, setMe] = useState<AdminMe | null>(null);
  const channel = useRef<ReturnType<typeof createTabChannel> | null>(null);
  const lastActivity = useRef(Date.now());

  const endLocalSession = useCallback(() => {
    clearSession();
    queryClient.clear();
    setMe(null);
    setStatus('anonymous');
  }, [queryClient]);

  /** Revoke this tab's refresh token on the server (best effort), then clear local state. */
  const revokeAndEnd = useCallback(async () => {
    const rt = getRefreshToken();
    endLocalSession();
    if (rt) await authApi.logout(rt).catch(() => undefined);
  }, [endLocalSession]);

  const logout = useCallback<AuthContextValue['logout']>(
    async (opts) => {
      channel.current?.post({ type: 'logout' });
      await revokeAndEnd();
      if (opts?.reason === 'idle') toast.info('Signed out after 30 minutes without activity.');
    },
    [revokeAndEnd],
  );

  // Restore the session on load: the access token lives in memory, so refresh first.
  useEffect(() => {
    if (!hasRefreshToken()) return;
    let cancelled = false;
    (async () => {
      try {
        await refreshSession();
        const profile = await authApi.getMe();
        if (!cancelled) {
          setMe(profile);
          setStatus('authenticated');
        }
      } catch {
        if (!cancelled) endLocalSession();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [endLocalSession]);

  // Refresh failure anywhere ends the session; RequireAuth then sends the admin to /login?next=…
  useEffect(
    () =>
      onSessionEvent((e) => {
        if (e.type === 'expired') {
          queryClient.clear();
          setMe(null);
          setStatus((prev) => {
            if (prev === 'authenticated') toast.error('Your session has ended. Sign in again.');
            return 'anonymous';
          });
        }
      }),
    [queryClient],
  );

  // Cross-tab: logout everywhere, and share activity so an idle tab doesn't sign out an active one.
  useEffect(() => {
    const ch = createTabChannel((m: TabMessage) => {
      if (m.type === 'logout') void revokeAndEnd();
      if (m.type === 'activity') lastActivity.current = Math.max(lastActivity.current, m.at);
    });
    channel.current = ch;
    return () => ch.close();
  }, [revokeAndEnd]);

  // Idle timeout.
  useEffect(() => {
    if (status !== 'authenticated') return;
    lastActivity.current = Date.now();
    let lastBroadcast = 0;
    const onActivity = () => {
      const now = Date.now();
      lastActivity.current = now;
      if (now - lastBroadcast > 15_000) {
        lastBroadcast = now;
        channel.current?.post({ type: 'activity', at: now });
      }
    };
    ACTIVITY_EVENTS.forEach((ev) => window.addEventListener(ev, onActivity, { passive: true }));
    const timer = window.setInterval(
      () => {
        if (Date.now() - lastActivity.current >= idleTimeoutMs) void logout({ reason: 'idle' });
      },
      Math.min(30_000, idleTimeoutMs / 2),
    );
    return () => {
      ACTIVITY_EVENTS.forEach((ev) => window.removeEventListener(ev, onActivity));
      window.clearInterval(timer);
    };
  }, [status, idleTimeoutMs, logout]);

  const login = useCallback<AuthContextValue['login']>(
    async (email, password) => {
      const pair = await authApi.login({ email, password });
      setTokens(pair);
      try {
        const profile = await authApi.getMe();
        queryClient.clear();
        setMe(profile);
        setStatus('authenticated');
      } catch (e) {
        endLocalSession();
        throw e;
      }
    },
    [queryClient, endLocalSession],
  );

  const can = useCallback((permission: Permission) => hasPermission(me?.role, permission), [me]);

  const value = useMemo<AuthContextValue>(() => ({ status, me, login, logout, can }), [status, me, login, logout, can]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

export function useCan(permission: Permission): boolean {
  return useAuth().can(permission);
}

export function loginErrorMessage(e: unknown): string {
  if (isApiError(e)) {
    if (e.status === 429) return 'Too many attempts, wait a minute.';
    if (e.status === 401) return 'Wrong email or password, or this admin account is inactive.';
    if (e.status === 403) return 'This admin account is inactive. Ask a super admin.';
    if (e.status === 422) return 'Enter a valid email and password.';
    return e.message;
  }
  return 'Sign in failed. Try again.';
}
