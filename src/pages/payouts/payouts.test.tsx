import { describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, signInAs } from '@/test/render';
import { http, HttpResponse } from 'msw';
import { db, server } from '@/mocks/server';

function pendingPayout() {
  return db.payouts.find((p) => p.status === 'PENDING_APPROVAL')!;
}

async function openPayout(name: string, amount: string) {
  const table = await screen.findByRole('table', { name: /payouts/i }, { timeout: 3000 });
  const user = userEvent.setup();
  await user.click(await within(table).findByRole('link', { name: `Open payout of ₹${amount} to ${name}` }));
  return { user, sheet: await screen.findByRole('dialog') };
}

describe('Payout review', () => {
  it('finance approves a payout after confirming, then checks the transfer status', async () => {
    signInAs('finance');
    const target = pendingPayout();
    renderApp('/payouts');
    const { user, sheet } = await openPayout(target.beneficiary_name, target.amount_inr);

    expect(await within(sheet).findByText('Awaiting approval')).toBeInTheDocument();
    expect(within(sheet).queryByRole('link', { name: 'Open user' })).not.toBeInTheDocument(); // finance can't open users
    await user.click(within(sheet).getByRole('button', { name: /approve and send/i }));

    const confirm = await screen.findByRole('dialog', { name: 'Send this payout?' });
    expect(within(confirm).getByText(target.vpa)).toBeInTheDocument();
    expect(target.status).toBe('PENDING_APPROVAL'); // nothing sent before confirming
    await user.click(within(confirm).getByRole('button', { name: `Send ₹${target.amount_inr}` }));

    await waitFor(() => expect(target.status).toBe('PROCESSING'));
    expect(db.audit[0]?.action).toBe('payout.approve');
    const check = await within(sheet).findByRole('button', { name: /check status with cashfree/i });
    await user.click(check);
    await waitFor(() => expect(target.status).toBe('PAID'));
    expect(await within(sheet).findByText('Paid')).toBeInTheDocument();
  });

  it('reject needs a reason of at least 3 characters and sends it', async () => {
    signInAs('super_admin');
    const target = pendingPayout();
    renderApp('/payouts');
    const { user, sheet } = await openPayout(target.beneficiary_name, target.amount_inr);
    await user.click(await within(sheet).findByRole('button', { name: /^reject$/i }));

    const dialog = await screen.findByRole('dialog', { name: 'Reject payout' });
    await user.type(within(dialog).getByRole('textbox'), 'no');
    await user.click(within(dialog).getByRole('button', { name: 'Reject payout' }));
    expect(await within(dialog).findByText('At least 3 characters')).toBeInTheDocument();
    expect(target.status).toBe('PENDING_APPROVAL');

    await user.type(within(dialog).getByRole('textbox'), 't the right UPI name');
    await user.click(within(dialog).getByRole('button', { name: 'Reject payout' }));
    await waitFor(() => expect(target.status).toBe('REJECTED'));
    expect(target.rejection_reason).toBe('not the right UPI name');
  });

  it('roles without payouts.read cannot open the page', async () => {
    signInAs('support');
    renderApp('/payouts');
    expect(await screen.findByText("You don't have access to this.", {}, { timeout: 3000 })).toBeInTheDocument();
  });
});

describe('Host earnings', () => {
  it('says the backend needs updating when the earnings API is missing', async () => {
    server.use(http.get('*/api/v1/admin/host-earnings', () => HttpResponse.json({ detail: 'Not Found' }, { status: 404 })));
    signInAs('finance');
    renderApp('/payouts?tab=hosts');
    expect(await screen.findByText('Host earnings need a backend update', {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Totals across hosts' })).not.toBeInTheDocument();
  });

  it('lists hosts with balances and totals, and opens one host in a side panel', async () => {
    signInAs('finance');
    renderApp('/payouts?tab=hosts');
    const totals = await screen.findByRole('region', { name: 'Totals across hosts' }, { timeout: 3000 });
    await waitFor(() => expect(within(totals).getByText(String(db.hosts.length))).toBeInTheDocument());

    const table = await screen.findByRole('table', { name: 'Host earnings' });
    const host = db.hosts[0]!;
    const user = userEvent.setup();
    const name = host.display_name!;
    await user.click(await within(table).findByRole('link', { name: new RegExp(`^Open ${name}$`) }));
    const sheet = await screen.findByRole('dialog');
    const card = await within(sheet).findByRole('region', { name: 'Host earnings' });
    expect(await within(card).findByText('Available now')).toBeInTheDocument();
    await user.click(within(card).getByRole('tab', { name: 'Earnings ledger' }));
    expect(await within(card).findByRole('table', { name: 'Earnings ledger' })).toBeInTheDocument();
  });

  it('shows the earnings card on a host’s user page and not on other users', async () => {
    signInAs('super_admin');
    const host = db.hosts[0]!;
    const { unmount } = renderApp(`/users/${host.user_id}`);
    expect(await screen.findByRole('region', { name: 'Host earnings' }, { timeout: 3000 })).toBeInTheDocument();
    unmount();

    const notHost = db.users.find((u) => !db.hosts.some((h) => h.user_id === u.id) && u.status === 'active')!;
    renderApp(`/users/${notHost.id}`);
    expect(await screen.findByRole('region', { name: 'KYC verification' }, { timeout: 3000 })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Host earnings' })).not.toBeInTheDocument());
  });
});
