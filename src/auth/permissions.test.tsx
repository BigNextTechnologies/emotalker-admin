import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { hasPermission, permissionsFor } from './permissions';
import { renderApp, signInAs } from '@/test/render';

describe('permission map', () => {
  it('mirrors the backend map', () => {
    expect(hasPermission('super_admin', 'users.delete')).toBe(true);
    expect(hasPermission('support', 'users.block')).toBe(true);
    expect(hasPermission('support', 'users.read')).toBe(false);
    expect(hasPermission('finance', 'offers.read')).toBe(true);
    expect(hasPermission('finance', 'offers.manage')).toBe(false);
    expect(hasPermission('finance', 'payouts.manage')).toBe(true);
    expect(hasPermission('finance', 'referrals.read')).toBe(true);
    expect(hasPermission('finance', 'referrals.manage')).toBe(false);
    expect(hasPermission('support', 'referrals.read')).toBe(false);
    expect(hasPermission('super_admin', 'payouts.read')).toBe(true);
    expect(hasPermission('support', 'payouts.read')).toBe(false);
    expect(permissionsFor('admin')).toEqual([]);
    expect(permissionsFor('nonsense')).toEqual([]);
  });
});

async function nav() {
  // jsdom has no CSS, so the icon rail and the full sidebar are both present; use the full one.
  const navs = await screen.findAllByRole('navigation', { name: 'Main' }, { timeout: 3000 });
  return within(navs.at(-1)!);
}

describe('permission gating in the UI', () => {
  it('super_admin sees every section and every user action', async () => {
    signInAs('super_admin');
    renderApp('/users/b0000000-0000-4000-8000-000000000002');
    const n = await nav();
    for (const label of ['Users', 'Offers', 'Referrals', 'Host payouts', 'Admins', 'Audit logs']) expect(n.getByText(label)).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /edit/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^block$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /delete/i })).toBeInTheDocument();
  });

  it('finance sees Offers, Referrals and Payouts only, and no offer edit controls', async () => {
    signInAs('finance');
    renderApp('/offers?tab=rules');
    const n = await nav();
    expect(n.getByText('Offers')).toBeInTheDocument();
    expect(n.getByText('Referrals')).toBeInTheDocument();
    expect(n.getByText('Host payouts')).toBeInTheDocument();
    expect(n.queryByText('Users')).not.toBeInTheDocument();
    expect(n.queryByText('Admins')).not.toBeInTheDocument();
    expect(await screen.findAllByRole('button', { name: /^view /i }, { timeout: 3000 })).not.toHaveLength(0);
    expect(screen.queryByRole('button', { name: /^edit /i })).not.toBeInTheDocument();
  });

  it('shows an inline no-access state when the role lacks the page permission', async () => {
    signInAs('finance');
    renderApp('/admins');
    expect(await screen.findByText("You don't have access to this.", {}, { timeout: 3000 })).toBeInTheDocument();
  });

  it('a role with no pages gets the friendly empty screen', async () => {
    signInAs('admin');
    renderApp('/');
    expect(await screen.findByText('Your role has no pages yet', {}, { timeout: 3000 })).toBeInTheDocument();
  });
});
