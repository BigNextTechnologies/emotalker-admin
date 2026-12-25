import { describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, signInAs } from '@/test/render';
import { server } from '@/mocks/server';
import { NO_PHONE_USER } from '@/mocks/notifications';

const USER = 'b0000000-0000-4000-8000-000000000002';

function captureSends() {
  const bodies: unknown[] = [];
  server.events.on('request:start', async ({ request }) => {
    const url = new URL(request.url);
    if (request.method === 'POST' && url.pathname === '/api/v1/admin/notifications') bodies.push(await request.clone().json());
  });
  return bodies;
}

describe('Push notifications', () => {
  it('counts the audience, confirms, sends and lists the notification', async () => {
    signInAs('super_admin');
    const sends = captureSends();
    renderApp('/notifications');
    const user = userEvent.setup();

    expect(await screen.findByText(/Reaches 900 users on 1,000 phones \(800 Android, 200 iPhone\)/, {}, { timeout: 3000 })).toBeInTheDocument();
    const send = screen.getByRole('button', { name: /send notification/i });
    expect(send).toBeDisabled();

    await user.type(screen.getByLabelText('Title'), 'Weekend offer');
    await user.type(screen.getByLabelText('Message'), 'Extra coins until Sunday.');
    const preview = screen.getByLabelText('Preview');
    expect(within(preview).getByText('Weekend offer')).toBeInTheDocument();

    await user.click(send);
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('goes to 1,000 phones');
    await user.click(within(dialog).getByRole('button', { name: 'Send to 1,000 phones' }));

    await waitFor(() => expect(sends).toHaveLength(1));
    expect(sends[0]).toEqual({ title: 'Weekend offer', body: 'Extra coins until Sunday.', link: null, audience: 'everyone', platform: 'all', user_id: null });
    const table = await screen.findByRole('table', { name: 'Sent notifications' }, { timeout: 3000 });
    expect(await within(table).findByText('Weekend offer')).toBeInTheDocument();
    expect(within(table).getByText(/of 1,000 delivered/)).toBeInTheDocument();
  });

  it('opens from a user profile with that user chosen', async () => {
    signInAs('super_admin');
    const { router } = renderApp(`/users/${USER}`);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('link', { name: /notify/i }, { timeout: 3000 }));
    expect(router.state.location.pathname).toBe('/notifications');
    expect(await screen.findByLabelText('User ID')).toHaveValue(USER);
    expect(await screen.findByText(/Reaches 1 user on 1 phone/, {}, { timeout: 3000 })).toBeInTheDocument();
  });

  it('will not send to a user with no phone', async () => {
    signInAs('super_admin');
    renderApp(`/notifications?user=${NO_PHONE_USER}`);
    const user = userEvent.setup();
    expect(await screen.findByText(/Nobody here has a phone/, {}, { timeout: 3000 })).toBeInTheDocument();
    await user.type(screen.getByLabelText('Title'), 'Hi');
    await user.type(screen.getByLabelText('Message'), 'Hello');
    expect(screen.getByRole('button', { name: /send notification/i })).toBeDisabled();
  });

  it('is hidden from roles without the permission', async () => {
    signInAs('finance');
    renderApp('/notifications');
    expect(await screen.findByText(/don.t have access/i, {}, { timeout: 3000 })).toBeInTheDocument();
  });
});
