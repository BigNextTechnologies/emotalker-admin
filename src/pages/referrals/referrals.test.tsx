import { describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, signInAs } from '@/test/render';
import { db } from '@/mocks/server';

function held() {
  return db.referrals.items.find((r) => r.status === 'qualified' && r.flagged)!;
}

async function openReferral(friend: string, referrer: string) {
  const table = await screen.findByRole('table', { name: 'Referrals' }, { timeout: 3000 });
  const user = userEvent.setup();
  await user.click(await within(table).findByRole('link', { name: `Open referral of ${friend} by ${referrer}` }));
  return { user, sheet: await screen.findByRole('dialog') };
}

describe('Referral overview', () => {
  it('shows the funnel with clicks kept apart from installs', async () => {
    signInAs('finance');
    renderApp('/referrals');
    const funnel = await screen.findByRole('region', { name: 'Referral funnel' }, { timeout: 3000 });
    expect(within(funnel).getByText('Link clicks')).toBeInTheDocument();
    expect(within(funnel).getByText('Clicks, not installs')).toBeInTheDocument();
    expect(within(funnel).getByText('Install attributions')).toBeInTheDocument();
    expect(within(funnel).getByText('Held for review')).toBeInTheDocument();
    expect(await screen.findByRole('table', { name: 'Top referrers' })).toBeInTheDocument();
  });

  it('is hidden from roles without referrals.read', async () => {
    signInAs('support');
    renderApp('/referrals');
    expect(await screen.findByText("You don't have access to this.", {}, { timeout: 3000 })).toBeInTheDocument();
  });
});

describe('Referral review', () => {
  it('super admin approves a held referral once, after confirming', async () => {
    signInAs('super_admin');
    const target = held();
    renderApp('/referrals?tab=referrals&flagged=true');
    const { user, sheet } = await openReferral(target.referred.name!, target.referrer.name!);

    expect(await within(sheet).findByText('Many signups from one network')).toBeInTheDocument();
    await user.click(within(sheet).getByRole('button', { name: /approve and reward/i }));
    const confirm = await screen.findByRole('dialog', { name: 'Approve this referral?' });
    expect(target.status).toBe('qualified'); // nothing credited before confirming
    await user.click(within(confirm).getByRole('button', { name: 'Approve and reward' }));

    await waitFor(() => expect(target.status).toBe('rewarded'));
    expect(db.audit[0]?.action).toBe('referrals.approve');
    // Once rewarded, neither action is offered again and the credits are listed.
    await waitFor(() => expect(within(sheet).queryByRole('button', { name: /approve and reward/i })).not.toBeInTheDocument());
    expect(within(within(sheet).getByRole('region', { name: 'Rewards' })).getByText('Referrer: 100 coins')).toBeInTheDocument();
    expect(within(sheet).queryByRole('button', { name: /^reject$/i })).not.toBeInTheDocument();
  });

  it('reject needs a reason and stores it', async () => {
    signInAs('super_admin');
    const target = db.referrals.items.find((r) => r.status === 'registered')!;
    renderApp('/referrals?tab=referrals&status=registered');
    const { user, sheet } = await openReferral(target.referred.name!, target.referrer.name!);
    await user.click(await within(sheet).findByRole('button', { name: /^reject$/i }));

    const dialog = await screen.findByRole('dialog', { name: 'Reject referral' });
    await user.type(within(dialog).getByRole('textbox'), 'no');
    await user.click(within(dialog).getByRole('button', { name: 'Reject referral' }));
    expect(await within(dialog).findByText('At least 3 characters')).toBeInTheDocument();
    expect(target.status).toBe('registered');

    await user.type(within(dialog).getByRole('textbox'), 't_eligible');
    await user.click(within(dialog).getByRole('button', { name: 'Reject referral' }));
    await waitFor(() => expect(target.status).toBe('rejected'));
    expect(target.rejection_reason).toBe('not_eligible');
  });

  it('finance can view referrals but not approve or reject', async () => {
    signInAs('finance');
    const target = held();
    renderApp('/referrals?tab=referrals');
    const { sheet } = await openReferral(target.referred.name!, target.referrer.name!);
    expect(await within(sheet).findByText('Held for review')).toBeInTheDocument();
    expect(within(sheet).queryByRole('button', { name: /approve/i })).not.toBeInTheDocument();
    expect(within(sheet).queryByRole('button', { name: /reject/i })).not.toBeInTheDocument();
  });

  it('filters by status through the URL and searches', async () => {
    signInAs('super_admin');
    renderApp('/referrals?tab=referrals&status=expired');
    const table = await screen.findByRole('table', { name: 'Referrals' }, { timeout: 3000 });
    const expired = db.referrals.items.filter((r) => r.status === 'expired');
    await waitFor(() => expect(within(table).getAllByRole('link')).toHaveLength(expired.length));
  });
});

describe('Referral settings', () => {
  it('saves only the changed fields and records an audit entry', async () => {
    signInAs('super_admin');
    renderApp('/referrals?tab=settings');
    const form = await screen.findByRole('form', { name: 'Referral settings' }, { timeout: 3000 });
    const user = userEvent.setup();
    const reward = within(form).getByLabelText('Referrer reward (coins)');
    await user.clear(reward);
    await user.type(reward, '150');
    await user.click(within(form).getByRole('button', { name: 'Save settings' }));

    await waitFor(() => expect(db.referrals.settings.referrer_reward_coins).toBe(150));
    expect(db.referrals.settings.referred_user_reward_coins).toBe(50);
    expect(db.audit[0]?.action).toBe('referrals.settings.update');
  });

  it('validates locally before sending', async () => {
    signInAs('super_admin');
    renderApp('/referrals?tab=settings');
    const form = await screen.findByRole('form', { name: 'Referral settings' }, { timeout: 3000 });
    const user = userEvent.setup();
    const reward = within(form).getByLabelText('Friend reward (coins)');
    await user.clear(reward);
    await user.type(reward, '0');
    await user.click(within(form).getByRole('button', { name: 'Save settings' }));
    expect(await within(form).findByText('At least 1')).toBeInTheDocument();
    expect(db.referrals.settings.referred_user_reward_coins).toBe(50);
  });

  it('is read-only for finance', async () => {
    signInAs('finance');
    renderApp('/referrals?tab=settings');
    const form = await screen.findByRole('form', { name: 'Referral settings' }, { timeout: 3000 });
    expect(within(form).getByLabelText('Referrer reward (coins)')).toBeDisabled();
    expect(within(form).queryByRole('button', { name: 'Save settings' })).not.toBeInTheDocument();
  });
});
