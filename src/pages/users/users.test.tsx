import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, signInAs } from '@/test/render';
import { db, server } from '@/mocks/server';

function captureUserListQueries() {
  const seen: URLSearchParams[] = [];
  server.events.on('request:start', ({ request }) => {
    const url = new URL(request.url);
    if (url.pathname === '/api/v1/admin/users') seen.push(url.searchParams);
  });
  return seen;
}

describe('Users list filters', () => {
  it('reads filters from the URL, sends them to the API, and writes changes back', async () => {
    signInAs('super_admin');
    const seen = captureUserListQueries();
    const { router } = renderApp('/users?status=active&search=nair&sort_by=name&sort_order=asc&limit=50');

    await waitFor(() => expect(seen.length).toBeGreaterThan(0), { timeout: 3000 });
    const q = seen.at(-1)!;
    expect(Object.fromEntries(q)).toMatchObject({ status: 'active', search: 'nair', sort_by: 'name', sort_order: 'asc', limit: '50', page: '1' });
    expect(screen.getByRole('searchbox', { name: 'Search users' })).toHaveValue('nair');

    // Click the Email header to sort; URL and request follow.
    const user = userEvent.setup();
    const table = await screen.findByRole('table', { name: 'Users' }, { timeout: 3000 });
    await user.click(within(table).getByRole('button', { name: /email/i }));
    await waitFor(() => expect(router.state.location.search).toContain('sort_by=email'));
    expect(router.state.location.search).toContain('status=active');
    await waitFor(() => expect(seen.at(-1)!.get('sort_by')).toBe('email'));
  });

  it('debounces typing into the URL search param', async () => {
    signInAs('super_admin');
    const { router } = renderApp('/users');
    const user = userEvent.setup();
    const box = await screen.findByRole('searchbox', { name: 'Search users' }, { timeout: 3000 });
    await user.type(box, 'menon');
    await waitFor(() => expect(router.state.location.search).toContain('search=menon'), { timeout: 2000 });
  });
});

const ACTIVE_USER = 'b0000000-0000-4000-8000-000000000002';

describe('User actions', () => {
  it('block requires a reason and never sends an empty one', async () => {
    signInAs('super_admin');
    let blockCalls = 0;
    server.events.on('request:start', ({ request }) => {
      if (request.url.endsWith('/block')) blockCalls += 1;
    });
    renderApp(`/users/${ACTIVE_USER}`);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /^block$/i }, { timeout: 3000 }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Block user' }));
    expect(await within(dialog).findByText('Give a reason for blocking')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Reason'), '   ');
    await user.click(within(dialog).getByRole('button', { name: 'Block user' }));
    expect(within(dialog).getByText('Give a reason for blocking')).toBeInTheDocument();
    expect(blockCalls).toBe(0);

    await user.clear(within(dialog).getByLabelText('Reason'));
    await user.type(within(dialog).getByLabelText('Reason'), 'Spam calls to hosts');
    await user.click(within(dialog).getByRole('button', { name: 'Block user' }));
    await waitFor(() => expect(blockCalls).toBe(1));
    await waitFor(() => expect(db.users.find((u) => u.id === ACTIVE_USER)!.status).toBe('blocked'));
  });

  it('maps a server 422 onto the reason field', async () => {
    signInAs('super_admin');
    server.use(
      http.post('*/api/v1/admin/users/:id/block', () =>
        HttpResponse.json({ detail: [{ loc: ['body', 'reason'], msg: 'Reason is too vague' }] }, { status: 422 }),
      ),
    );
    renderApp(`/users/${ACTIVE_USER}`);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /^block$/i }, { timeout: 3000 }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Reason'), 'x');
    await user.click(within(dialog).getByRole('button', { name: 'Block user' }));
    const err = await within(dialog).findByText('Reason is too vague');
    expect(within(dialog).getByLabelText('Reason')).toHaveAttribute('aria-invalid', 'true');
    expect(err).toBeInTheDocument();
  });

  it('delete stays disabled until the exact email is typed', async () => {
    signInAs('super_admin');
    const target = db.users.find((u) => u.id === ACTIVE_USER)!;
    const email = target.email;
    const { router } = renderApp(`/users/${ACTIVE_USER}`);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /delete/i }, { timeout: 3000 }));
    const dialog = await screen.findByRole('dialog');
    const confirm = within(dialog).getByRole('button', { name: 'Delete user' });
    expect(confirm).toBeDisabled();
    const input = within(dialog).getByLabelText(/type the user's email/i);
    await user.type(input, 'wrong@example.com');
    expect(confirm).toBeDisabled();
    await user.clear(input);
    await user.type(input, email.toUpperCase());
    expect(confirm).toBeEnabled();
    await user.click(confirm);
    await waitFor(() => expect(router.state.location.pathname).toBe('/users'));
    expect(target.status).toBe('deleted');
  });
});

describe('User KYC', () => {
  afterEach(() => vi.restoreAllMocks());

  it('shows PAN and UPI details and opens the PAN card with one audited fetch', async () => {
    signInAs('super_admin');
    // jsdom has no blob URLs.
    URL.createObjectURL ??= () => '';
    URL.revokeObjectURL ??= () => {};
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:pan-card');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    let pdfFetches = 0;
    server.events.on('request:start', ({ request }) => {
      if (request.url.endsWith('/pan-document')) pdfFetches += 1;
    });

    renderApp(`/users/${ACTIVE_USER}`);
    const scope = within(await screen.findByRole('region', { name: 'KYC verification' }, { timeout: 3000 }));
    await waitFor(() => expect(scope.getByText('DigiLocker')).toBeInTheDocument(), { timeout: 3000 });
    expect(scope.getAllByText('Verified').length).toBeGreaterThanOrEqual(2); // overall + PAN step
    expect(scope.getByText(/^XXXXXX/)).toBeInTheDocument();
    expect(scope.getByText(/@okaxis$/)).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(scope.getByRole('button', { name: /view pan card/i }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByTitle('PAN card PDF')).toHaveAttribute('src', 'blob:pan-card');
    expect(within(dialog).getByRole('link', { name: /download pdf/i })).toHaveAttribute('href', 'blob:pan-card');
    expect(pdfFetches).toBe(1);
    expect(db.audit[0]?.action).toBe('kyc.pan_document.download');

    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:pan-card');
  });

  it('says so when the user has not started KYC', async () => {
    signInAs('super_admin');
    renderApp('/users/b0000000-0000-4000-8000-000000000001');
    expect(await screen.findByText("This user hasn't started PAN or UPI verification.", undefined, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /view pan card/i })).not.toBeInTheDocument();
  });
});
