import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, signInAs } from '@/test/render';
import { seedCallDiagnostics } from '@/mocks/callDiagnostics';
import { logsAsText, offset } from './CallLogsPage';

const USER = 'b0000000-0000-4000-8000-000000000002';
const CALL = 'c0000000-0000-4000-8000-000000000001';

describe('Call logs', () => {
  it('links from the user’s calls list to the logs of both phones', async () => {
    signInAs('super_admin');
    const { router } = renderApp(`/users/${USER}`);
    const user = userEvent.setup();
    // The table and the narrow-screen cards both render the link.
    const links = await screen.findAllByRole('link', { name: /open call logs \(6 lines\)/i }, { timeout: 3000 });
    await user.click(links[0]!);
    expect(router.state.location.pathname).toBe(`/calls/${CALL}/logs`);

    const list = await screen.findByRole('list', { name: 'Call log lines' }, { timeout: 3000 });
    expect(within(list).getAllByRole('listitem')).toHaveLength(6);
    expect(screen.getByText(/samsung SM-A155F/)).toBeInTheDocument();
    expect(screen.getByText(/Apple iPhone18,3/)).toBeInTheDocument();
    expect(screen.getByText('Permissions for the call: microphone=not allowed, camera=allowed')).toBeInTheDocument();
  });

  it('filters by search text', async () => {
    signInAs('super_admin');
    renderApp(`/calls/${CALL}/logs`);
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Search', {}, { timeout: 3000 }), 'microphone');
    const list = screen.getByRole('list', { name: 'Call log lines' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
  });

  it('hides the logs column and page from roles without call_logs.read', async () => {
    signInAs('finance');
    renderApp(`/calls/${CALL}/logs`);
    expect(await screen.findByText(/don.t have access/i, {}, { timeout: 3000 })).toBeInTheDocument();
  });

  it('formats a plain-text export with both devices', () => {
    const d = seedCallDiagnostics(CALL, USER);
    const text = logsAsText(d, d.lines);
    expect(text).toContain('host phone: samsung SM-A155F · Android 15 (API 35) · app 1.0.0+78');
    expect(text).toContain('host   ERROR   [permission] Permissions for the call');
    expect(offset('2026-12-24T12:30:12.400Z', Date.parse('2026-12-24T12:30:00Z'))).toBe('+12.4s');
  });
});
