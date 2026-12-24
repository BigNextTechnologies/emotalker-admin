import { describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { renderApp, signInAs } from '@/test/render';
import { db, server } from '@/mocks/server';

const held = () => db.referrals.find((r) => r.kind === 'organic' && r.status === 'qualified' && r.flagged)!;

async function openReferral(r: ReturnType<typeof held>, tableName: RegExp | string = 'Referrals held for review') {
  const table = await screen.findByRole('table', { name: tableName }, { timeout: 3000 });
  const user = userEvent.setup();
  const link = (await within(table).findAllByRole('link', { name: `Open referral of ${r.referred.name} by ${r.kind === 'campaign' ? r.campaign_name : r.referrer?.name}` }))[0]!;
  await user.click(link);
  return { user, sheet: await screen.findByRole('dialog') };
}

describe('Referral review', () => {
  it('the review queue lists only held referrals and counts them on the tab', async () => {
    signInAs('super_admin');
    renderApp('/referrals');
    const table = await screen.findByRole('table', { name: 'Referrals held for review' }, { timeout: 3000 });
    const count = db.referrals.filter((r) => r.status === 'qualified' && r.flagged).length;
    await waitFor(() => expect(within(table).getAllByText('Held for review')).toHaveLength(count));
    expect(screen.getByRole('tab', { name: new RegExp(`To review\\s*${count}`) })).toBeInTheDocument();
  });

  it('super admin approves a held referral after confirming, and both rewards are credited', async () => {
    signInAs('super_admin');
    const target = held();
    renderApp('/referrals');
    const { user, sheet } = await openReferral(target);

    const flags = await within(sheet).findByRole('note', { name: 'Fraud signals' });
    expect(within(flags).getByText('Many signups from one network today')).toBeInTheDocument();
    await user.click(within(sheet).getByRole('button', { name: /approve and reward/i }));

    const confirm = await screen.findByRole('dialog', { name: 'Approve this referral?' });
    expect(target.status).toBe('qualified'); // nothing credited before confirming
    await user.click(within(confirm).getByRole('button', { name: 'Approve and reward' }));

    await waitFor(() => expect(target.status).toBe('rewarded'));
    expect(db.audit[0]?.action).toBe('referrals.approve');
    expect(await within(sheet).findByText('To the referrer')).toBeInTheDocument();
    expect(within(sheet).getAllByText('Rewarded').length).toBeGreaterThanOrEqual(2); // pill and timeline row
    expect(within(sheet).queryByRole('button', { name: /approve and reward/i })).not.toBeInTheDocument();
  });

  it('reject needs a 3–60 character reason and sends it', async () => {
    signInAs('super_admin');
    const target = held();
    renderApp('/referrals');
    const { user, sheet } = await openReferral(target);
    await user.click(await within(sheet).findByRole('button', { name: /^reject$/i }));

    const dialog = await screen.findByRole('dialog', { name: 'Reject referral' });
    await user.type(within(dialog).getByRole('textbox'), 'no');
    await user.click(within(dialog).getByRole('button', { name: 'Reject referral' }));
    expect(await within(dialog).findByText('At least 3 characters')).toBeInTheDocument();
    expect(target.status).toBe('qualified');

    await user.type(within(dialog).getByRole('textbox'), 't_same_person');
    await user.click(within(dialog).getByRole('button', { name: 'Reject referral' }));
    await waitFor(() => expect(target.status).toBe('rejected'));
    expect(target.rejection_reason).toBe('not_same_person');
    expect(db.audit[0]?.action).toBe('referrals.reject');
  });

  it('finance can look but not approve, reject or change settings', async () => {
    signInAs('finance');
    const target = held();
    renderApp('/referrals');
    const { sheet } = await openReferral(target);
    expect(await within(sheet).findByText(target.referral_code)).toBeInTheDocument();
    expect(within(sheet).queryByRole('button', { name: /approve/i })).not.toBeInTheDocument();
    expect(within(sheet).queryByRole('button', { name: /reject/i })).not.toBeInTheDocument();
    expect(within(sheet).queryByRole('link', { name: 'Open user' })).not.toBeInTheDocument(); // finance can't open users
  });

  it('roles without referrals.read cannot open the page', async () => {
    signInAs('support');
    renderApp('/referrals');
    expect(await screen.findByText("You don't have access to this.", {}, { timeout: 3000 })).toBeInTheDocument();
  });

  it('the all tab filters by the search in the URL', async () => {
    signInAs('super_admin');
    const r = db.referrals[0]!;
    renderApp(`/referrals?tab=all&search=${r.referral_code}`);
    const table = await screen.findByRole('table', { name: 'Organic referrals' }, { timeout: 3000 });
    const expected = db.referrals.filter((x) => x.kind === 'organic' && x.referral_code === r.referral_code).length;
    await waitFor(() => expect(within(table).getAllByRole('link')).toHaveLength(Math.min(expected, 25)));
  });

  it('exports the current list as CSV', async () => {
    signInAs('finance');
    let url = '';
    server.use(
      http.get('*/api/v1/admin/referrals/export.csv', ({ request }) => {
        url = request.url;
        return new HttpResponse('id\n', { headers: { 'Content-Type': 'text/csv' } });
      }),
    );
    URL.createObjectURL ??= () => 'blob:mock';
    URL.revokeObjectURL ??= () => {};
    renderApp('/referrals?tab=all&status=rewarded');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /export csv/i }, { timeout: 3000 }));
    await waitFor(() => expect(url).toContain('status=rewarded'));
    expect(url).not.toContain('page=');
    expect(await screen.findByText(/export downloaded/i)).toBeInTheDocument();
  });
});

describe('Referral overview and settings', () => {
  it('shows the funnel totals', async () => {
    signInAs('finance');
    renderApp('/referrals?tab=overview');
    const totals = await screen.findByRole('region', { name: 'Referral totals' }, { timeout: 3000 });
    expect(within(totals).getByText('Coins awarded')).toBeInTheDocument();
    expect(within(totals).getByText('Held for review')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Referral funnel' })).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Top referrers' })).toBeInTheDocument();
  });

  it('saves only the changed fields, and an empty cap means no cap', async () => {
    signInAs('super_admin');
    let sent: Record<string, unknown> | null = null;
    server.events.on('request:start', async ({ request }) => {
      if (request.method === 'PATCH' && request.url.includes('/admin/referrals/settings')) sent = (await request.clone().json()) as Record<string, unknown>;
    });
    renderApp('/referrals?tab=settings');
    const user = userEvent.setup();
    const coins = await screen.findByLabelText('Coins for the referrer', {}, { timeout: 3000 });
    await user.clear(coins);
    await user.type(coins, '150');
    await user.clear(screen.getByLabelText('Lifetime referrals per referrer'));
    await user.click(screen.getByRole('button', { name: 'Save settings' }));

    await waitFor(() => expect(db.referralSettings.referrer_reward_coins).toBe(150));
    expect(sent).toEqual({ referrer_reward_coins: 150, max_referrals_per_user: null });
    expect(db.referralSettings.max_referrals_per_user).toBeNull();
    expect(db.audit[0]?.action).toBe('referrals.settings.update');
    server.events.removeAllListeners();
  });

  it('rejects out-of-range values before sending', async () => {
    signInAs('super_admin');
    renderApp('/referrals?tab=settings');
    const user = userEvent.setup();
    const coins = await screen.findByLabelText('Coins for the referrer', {}, { timeout: 3000 });
    await user.clear(coins);
    await user.type(coins, '0');
    await user.click(screen.getByRole('button', { name: 'Save settings' }));
    expect(await screen.findByText('At least 1')).toBeInTheDocument();
    expect(db.referralSettings.referrer_reward_coins).toBe(100);
  });

  it('finance sees settings read-only', async () => {
    signInAs('finance');
    renderApp('/referrals?tab=settings');
    expect(await screen.findByLabelText('Coins for the referrer', {}, { timeout: 3000 })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Save settings' })).not.toBeInTheDocument();
  });
});
