import { describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, signInAs } from '@/test/render';
import { db } from '@/mocks/server';

// jsdom has no canvas; the QR library is tested upstream, here we only check the wiring.
vi.mock('qrcode', () => ({
  default: {
    toDataURL: vi.fn(async (value: string) => `data:image/png;base64,${btoa(value)}`),
    toString: vi.fn(async () => '<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
  },
}));

const store = () => db.marketingCampaigns;
const tea = () => store().campaigns.find((c) => c.slug === 'tea-cup-chennai')!;
const influencer = () => store().campaigns.find((c) => c.slug === 'influencer-priya')!;

describe('Marketing campaigns', () => {
  it('lists campaigns with their codes and results', async () => {
    signInAs('super_admin');
    renderApp('/campaigns');
    const table = await screen.findByRole('table', { name: 'Marketing campaigns' }, { timeout: 3000 });
    expect(await within(table).findByText('Tea Cup QR – Chennai')).toBeInTheDocument();
    expect(within(table).getByText('Influencer – Priya')).toBeInTheDocument();
    expect(within(table).getByText(tea().referral_code!)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /New campaign/ })).toBeInTheDocument();
  });

  it('finance can view campaigns but not create or change them', async () => {
    signInAs('finance');
    renderApp('/campaigns');
    await screen.findByRole('table', { name: 'Marketing campaigns' }, { timeout: 3000 });
    expect(screen.queryByRole('link', { name: /New campaign/ })).not.toBeInTheDocument();
    renderApp(`/campaigns/${tea().id}?tab=settings`);
    const name = await screen.findByLabelText('Name', {}, { timeout: 3000 });
    expect(name).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Pause' })).not.toBeInTheDocument();
  });

  it('support has no access to campaigns', async () => {
    signInAs('support');
    renderApp('/campaigns');
    await waitFor(() => expect(screen.queryByRole('table', { name: 'Marketing campaigns' })).not.toBeInTheDocument());
    expect(screen.queryByRole('link', { name: 'Marketing campaigns' })).not.toBeInTheDocument();
  });

  it('creates a Tea Cup style draft with its own rewards and opens it', async () => {
    signInAs('super_admin');
    const beneficiary = db.users.find((u) => u.status === 'active')!;
    const { router } = renderApp('/campaigns/new');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Name', {}, { timeout: 3000 }), 'Tea Cup Bengaluru');
    expect(screen.getByLabelText('Slug')).toHaveValue('tea-cup-bengaluru');
    await user.type(screen.getByLabelText('Code (optional)'), 'TEACUPBLR');
    await user.type(screen.getByLabelText('Reward account (user ID)'), beneficiary.id);
    const referrer = screen.getByLabelText('Referrer coins');
    await user.clear(referrer);
    await user.type(referrer, '120');
    const friend = screen.getByLabelText('New user coins');
    await user.clear(friend);
    await user.type(friend, '40');
    await user.click(screen.getByRole('button', { name: 'Create draft' }));

    await waitFor(() => expect(store().campaigns.some((c) => c.slug === 'tea-cup-bengaluru')).toBe(true), { timeout: 3000 });
    const created = store().campaigns.find((c) => c.slug === 'tea-cup-bengaluru')!;
    expect(created).toMatchObject({
      status: 'draft', referral_code: 'TEACUPBLR', beneficiary_user_id: beneficiary.id,
      referrer_reward_coins: 120, friend_reward_coins: 40, utm_source: 'qr_code', utm_campaign: 'tea-cup-bengaluru',
    });
    await waitFor(() => expect(router.state.location.pathname).toBe(`/campaigns/${created.id}`));
    // Another campaign's settings are untouched.
    expect(tea()).toMatchObject({ referrer_reward_coins: 100, friend_reward_coins: 50 });
    expect(db.audit[0]).toMatchObject({ action: 'marketing.campaign.create', target_id: created.id });
  });

  it('rejects a code shaped like a user referral code before saving', async () => {
    signInAs('super_admin');
    renderApp('/campaigns/new');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Name', {}, { timeout: 3000 }), 'Shape test');
    await user.type(screen.getByLabelText('Code (optional)'), 'ABCDEF1234');
    await user.click(screen.getByRole('button', { name: 'Create draft' }));
    expect(await screen.findByText(/Looks like a user’s code/)).toBeInTheDocument();
    expect(store().campaigns.some((c) => c.slug === 'shape-test')).toBe(false);
  });

  it('shows the QR code for the main link and each batch', async () => {
    signInAs('super_admin');
    renderApp(`/campaigns/${tea().id}?tab=links`);
    const main = await screen.findByRole('img', { name: /QR code for Tea Cup QR – Chennai$/ }, { timeout: 3000 });
    expect(main.getAttribute('src')).toContain(btoa(tea().link!));
    for (const b of tea().batches) {
      expect(await screen.findByRole('img', { name: new RegExp(b.name) })).toBeInTheDocument();
      expect(screen.getByText(b.link!)).toBeInTheDocument();
    }
  });

  it('adds a print batch with its own utm_content', async () => {
    signInAs('super_admin');
    renderApp(`/campaigns/${tea().id}?tab=links`);
    const user = userEvent.setup();
    const forms = await screen.findAllByLabelText('Name', {}, { timeout: 3000 });
    await user.type(forms[forms.length - 1]!, 'Madurai batch');
    await user.type(screen.getAllByLabelText('Batch tag (utm_content)').at(-1)!, 'madurai-1');
    await user.click(screen.getByRole('button', { name: /Add batch/ }));
    await waitFor(() => expect(tea().batches.some((b) => b.utm_content === 'madurai-1')).toBe(true));
    expect(await screen.findByText(/utm_content=madurai-1/)).toBeInTheDocument();
  });

  it('pauses an active campaign after confirming, and it can be activated again', async () => {
    signInAs('super_admin');
    renderApp(`/campaigns/${tea().id}`);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Pause' }, { timeout: 3000 }));
    const dialog = await screen.findByRole('alertdialog').catch(() => screen.findByRole('dialog'));
    await user.click(within(dialog).getByRole('button', { name: 'Pause' }));
    await waitFor(() => expect(tea().status).toBe('paused'));
    expect(await screen.findByRole('button', { name: 'Activate' })).toBeInTheDocument();
    expect(db.audit[0]).toMatchObject({ action: 'marketing.campaign.pause', target_id: tea().id });
  });

  it('activating a draft without a reward account is refused by the server and the draft stays', async () => {
    signInAs('super_admin');
    influencer().beneficiary_user_id = null;
    renderApp(`/campaigns/${influencer().id}`);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Activate' }, { timeout: 3000 }));
    const dialog = await screen.findByRole('alertdialog').catch(() => screen.findByRole('dialog'));
    await user.click(within(dialog).getByRole('button', { name: 'Activate' }));
    // The confirm dialog stays open on a failed action.
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Activate' })).not.toBeDisabled());
    expect(dialog).toBeInTheDocument();
    expect(influencer().status).toBe('draft');
  });

  it('shows clicks, first opens, sign-ups and coins on the results tab', async () => {
    signInAs('finance');
    renderApp(`/campaigns/${tea().id}`);
    expect(await screen.findByText('Link clicks', {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getByText('App first opens')).toBeInTheDocument();
    expect(screen.getAllByText('Sign-ups').length).toBeGreaterThan(0);
    expect(screen.getByText('Made a paid call')).toBeInTheDocument();
    expect(screen.getByText('Coins given')).toBeInTheDocument();
  });

  it('shows where each click came from on the activity tab', async () => {
    signInAs('finance');
    renderApp(`/campaigns/${tea().id}?tab=activity`);
    expect((await screen.findAllByText(/Instagram · .*India/, {}, { timeout: 3000 })).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Other website \(teablog\.in\)/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Dubai, United Arab Emirates/).length).toBeGreaterThan(0);
  });

  it('lists only this campaign’s referrals on its referrals tab', async () => {
    signInAs('super_admin');
    renderApp(`/campaigns/${tea().id}?tab=referrals`);
    const table = await screen.findByRole('table', { name: `Referrals from ${tea().name}` }, { timeout: 3000 });
    const count = db.referrals.filter((r) => r.campaign_id === tea().id).length;
    await waitFor(() => expect(within(table).getAllByRole('link')).toHaveLength(count));
  });

  it('approving a held campaign referral pays the amounts fixed at sign-up, not the live settings', async () => {
    signInAs('super_admin');
    const ref = db.referrals.find((r) => r.campaign_id === tea().id && r.status === 'qualified')!;
    tea().referrer_reward_coins = 999;
    renderApp(`/campaigns/${tea().id}?tab=referrals`);
    const user = userEvent.setup();
    const table = await screen.findByRole('table', { name: `Referrals from ${tea().name}` }, { timeout: 3000 });
    await user.click((await within(table).findAllByRole('link', { name: new RegExp(`Open referral of ${ref.referred.name}`) }))[0]!);
    const sheet = await screen.findByRole('dialog');
    await user.click(within(sheet).getByRole('button', { name: /Approve/ }));
    const confirm = (await screen.findAllByRole('alertdialog').catch(() => screen.findAllByRole('dialog'))).at(-1)!;
    await user.click(within(confirm).getByRole('button', { name: /Approve/ }));
    await waitFor(() => expect(ref.status).toBe('rewarded'));
    expect(ref.referrer_coins).toBe(100);
    expect(ref.referred_coins).toBe(50);
  });

  it('keeps organic referrals out of the campaign list and campaign referrals out of organic', async () => {
    signInAs('super_admin');
    renderApp('/referrals?tab=all');
    const table = await screen.findByRole('table', { name: 'Organic referrals' }, { timeout: 3000 });
    await waitFor(() => expect(within(table).getAllByRole('link').length).toBeGreaterThan(0));
    expect(within(table).queryByText(tea().name)).not.toBeInTheDocument();
  });
});
