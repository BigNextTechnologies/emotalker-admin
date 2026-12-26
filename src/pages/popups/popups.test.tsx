import { describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, signInAs } from '@/test/render';
import { server } from '@/mocks/server';

function capture(method: string) {
  const bodies: unknown[] = [];
  server.events.on('request:start', async ({ request }) => {
    const url = new URL(request.url);
    if (request.method === method && url.pathname.startsWith('/api/v1/admin/popups')) bodies.push(await request.clone().json());
  });
  return bodies;
}

describe('App popups', () => {
  it('creates an offer popup with a preview and lists it', async () => {
    signInAs('super_admin');
    const creates = capture('POST');
    renderApp('/popups');
    const user = userEvent.setup();

    const table = await screen.findByRole('table', { name: 'App popups' }, { timeout: 3000 });
    expect(await within(table).findByText('Weekend coin deal')).toBeInTheDocument();
    expect(within(table).getAllByText('840')[0]).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /new popup/i }));
    expect(screen.getByText('Add a title.')).toBeInTheDocument();
    const create = screen.getByRole('button', { name: 'Create popup' });
    expect(create).toBeDisabled();

    await user.type(screen.getByLabelText('Title'), 'New year offer');
    await user.type(screen.getByLabelText('Big line (optional)'), '2,000 coins');
    const preview = screen.getByLabelText('Preview');
    expect(within(preview).getByText('New year offer')).toBeInTheDocument();
    expect(within(preview).getByText('2,000 coins')).toBeInTheDocument();

    await user.click(screen.getByLabelText('Show countdown'));
    expect(screen.getByText('A countdown needs an end time.')).toBeInTheDocument();
    await user.click(screen.getByLabelText('Show countdown'));

    await user.click(create);
    await waitFor(() => expect(creates).toHaveLength(1));
    expect(creates[0]).toMatchObject({
      style: 'offer',
      title: 'New year offer',
      highlight: '2,000 coins',
      button_label: 'Buy now',
      link: '/coins',
      audience: 'everyone',
      frequency: 'once',
      user_id: null,
      starts_at: null,
      ends_at: null,
      is_active: true,
    });
    expect(await within(table).findByText('New year offer')).toBeInTheDocument();
  });

  it('edits and turns off a popup', async () => {
    signInAs('super_admin');
    const updates = capture('PUT');
    renderApp('/popups');
    const user = userEvent.setup();

    await user.click((await screen.findAllByRole('button', { name: 'Edit Weekend coin deal' }, { timeout: 3000 }))[0]!);
    const title = screen.getByLabelText('Title');
    expect(title).toHaveValue('Weekend coin deal');
    await user.clear(title);
    await user.type(title, 'Weekend deal');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(updates).toHaveLength(1));
    expect(updates[0]).toMatchObject({ title: 'Weekend deal', audience: 'callers', frequency: 'daily' });

    await user.click((await screen.findAllByRole('switch', { name: 'Turn off Weekend deal' }, { timeout: 3000 }))[0]!);
    await waitFor(() => expect(updates).toHaveLength(2));
    expect(updates[1]).toMatchObject({ title: 'Weekend deal', is_active: false });
  });

  it('is hidden from roles without the permission', async () => {
    signInAs('finance');
    renderApp('/popups');
    expect(await screen.findByText(/don.t have access/i, {}, { timeout: 3000 })).toBeInTheDocument();
  });
});
