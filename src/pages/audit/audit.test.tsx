import { describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, signInAs } from '@/test/render';

describe('Audit logs', () => {
  it('expands a row to show the before/after diff with changed keys marked', async () => {
    signInAs('super_admin');
    renderApp('/audit-logs?action=user.block');
    const table = await screen.findByRole('table', { name: 'Audit log entries' }, { timeout: 3000 });
    const user = userEvent.setup();
    await user.click(within(table).getAllByRole('button', { name: 'Show changes' })[0]!);
    const diff = await screen.findAllByRole('table', { name: 'Changes' });
    expect(diff.length).toBeGreaterThan(0);
    await waitFor(() => expect(within(diff[0]!).getByText('status').textContent).toContain('(changed)'));
  });
});
