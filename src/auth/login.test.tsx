import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp } from '@/test/render';
import { MOCK_PASSWORD } from '@/mocks/data';
import { server, db } from '@/mocks/server';
import { getRefreshToken } from '@/api/session';

describe('login and session', () => {
  it('redirects to /login?next=… and back after signing in', async () => {
    const { router } = renderApp('/audit-logs?action=user.block');
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(router.state.location.search).toBe(`?next=${encodeURIComponent('/audit-logs?action=user.block')}`);

    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Email'), 'super@emotalker.test');
    await user.type(screen.getByLabelText('Password'), MOCK_PASSWORD);
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/audit-logs'));
    expect(router.state.location.search).toBe('?action=user.block');
    expect(sessionStorage.getItem('emotalker_admin_rt')).toBeTruthy();
    expect(localStorage.getItem('emotalker_admin_rt')).toBeNull();
  });

  it('explains rate limiting', async () => {
    server.use(http.post('*/api/v1/admin/auth/login', () => HttpResponse.json({ detail: 'Too many login attempts' }, { status: 429 })));
    renderApp('/login');
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Email'), 'super@emotalker.test');
    await user.type(screen.getByLabelText('Password'), 'x');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Too many attempts, wait a minute.')).toBeInTheDocument();
  });

  it('logging out revokes the refresh token on the server', async () => {
    const admin = db.admins[0]!;
    const pair = db.issue(admin.id);
    sessionStorage.setItem('emotalker_admin_rt', pair.refresh_token);
    const { router } = renderApp('/me');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /log out of this device/i }, { timeout: 3000 }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(getRefreshToken()).toBeNull();
    expect(db.refresh.size).toBe(0);
  });
});
