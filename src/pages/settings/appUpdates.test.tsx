import { describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, signInAs } from '@/test/render';
import { server } from '@/mocks/server';
import { blocksMore, compareVersions, problems } from './AppUpdatesPage';

function capturePuts() {
  const puts: { platform: string; body: unknown }[] = [];
  server.events.on('request:start', async ({ request }) => {
    const url = new URL(request.url);
    if (request.method === 'PUT' && url.pathname.startsWith('/api/v1/admin/app-versions/')) {
      puts.push({ platform: url.pathname.split('/').pop()!, body: await request.clone().json() });
    }
  });
  return puts;
}

const form = {
  latest_version: '1.0.1',
  latest_build: '98',
  min_supported_version: '1.0.0',
  min_supported_build: '90',
  force_update: false,
  update_enabled: true,
  store_url: 'https://play.google.com/store/apps/details?id=io.bignext.emotalker',
  release_title: '',
  release_notes: '',
};

describe('App update rules', () => {
  it('orders versions by number, then build', () => {
    expect(compareVersions('1.2', 0, '1.10', 0)).toBeLessThan(0);
    expect(compareVersions('1.0', 5, '1.0.0', 5)).toBe(0);
    expect(compareVersions('1.0.0', 97, '1.0.0', 98)).toBeLessThan(0);
  });

  it('checks fields and the store link per platform', () => {
    expect(problems('android', form)).toEqual({});
    expect(problems('android', { ...form, latest_version: 'v1' }).latest_version).toBeTruthy();
    expect(problems('android', { ...form, min_supported_build: '99', min_supported_version: '1.0.1' }).min_supported_version).toMatch(/newer/);
    expect(problems('ios', form).store_url).toMatch(/apps\.apple\.com/);
    expect(problems('ios', { ...form, store_url: '' }).store_url).toMatch(/App Store link/);
    expect(problems('ios', { ...form, store_url: '', update_enabled: false })).toEqual({});
  });

  it('asks to confirm only when more versions get blocked', () => {
    expect(blocksMore(form, { ...form, release_title: 'x' })).toBe(false);
    expect(blocksMore(form, { ...form, min_supported_build: '95' })).toBe(true);
    expect(blocksMore(form, { ...form, force_update: true })).toBe(true);
    expect(blocksMore(form, { ...form, update_enabled: false, force_update: true })).toBe(false);
  });
});

describe('App Update Management', () => {
  it('saves Android and iOS separately, confirming a mandatory update', async () => {
    signInAs('super_admin');
    const puts = capturePuts();
    renderApp('/settings/app-updates');
    const user = userEvent.setup();

    const latestBuild = await screen.findByLabelText('Latest build number', {}, { timeout: 3000 });
    expect(latestBuild).toHaveValue('97');
    expect(screen.getByText(/Last updated/)).toBeInTheDocument();

    // Preview the dialog the app shows.
    expect(within(screen.getByLabelText('Optional update preview')).getByText('A New EmoTalker Update Is Available!')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Required' }));
    expect(within(screen.getByLabelText('Required update preview')).getByText('Update Required')).toBeInTheDocument();

    // Raising the minimum blocks more users: confirm first.
    const minBuild = screen.getByLabelText('Minimum supported build number');
    await user.clear(minBuild);
    await user.type(minBuild, '95');
    await user.click(screen.getByRole('button', { name: 'Save configuration' }));
    expect(await screen.findByText('Make this Android update mandatory?')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Yes, require it' }));
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0]).toMatchObject({ platform: 'android', body: { min_supported_build: 95, latest_build: 97, update_enabled: true } });

    // iOS has its own numbers and needs its App Store link before turning on.
    await user.click(screen.getByRole('tab', { name: /iOS/ }));
    const iosBuild = await screen.findByLabelText('Latest build number');
    expect(iosBuild).toHaveValue('1');
    await user.click(screen.getByLabelText('Update enabled'));
    expect(screen.getByText('Add the App Store link before turning updates on')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save configuration' })).toBeDisabled();
    await user.type(screen.getByLabelText('App Store URL'), 'https://apps.apple.com/in/app/emotalker/id1234567890');
    await user.clear(iosBuild);
    await user.type(iosBuild, '97');
    await user.click(screen.getByRole('button', { name: 'Save configuration' }));
    await waitFor(() => expect(puts).toHaveLength(2));
    expect(puts[1]).toMatchObject({
      platform: 'ios',
      body: { update_enabled: true, latest_build: 97, store_url: 'https://apps.apple.com/in/app/emotalker/id1234567890' },
    });
  });

  it('is hidden without app_updates.read', async () => {
    signInAs('support');
    renderApp('/settings/app-updates');
    expect(await screen.findByText(/access/i, {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.queryByLabelText('Latest build number')).not.toBeInTheDocument();
  });
});
