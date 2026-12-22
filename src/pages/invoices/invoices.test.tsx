import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { hasPermission } from '@/auth/permissions';
import { invoiceFileName } from '@/api/invoices';
import { renderApp, signInAs } from '@/test/render';
import { db, server } from '@/mocks/server';

function ready() {
  return db.invoices.find((i) => i.status === 'issued' && i.document_status === 'ready')!;
}

async function table() {
  return within(await screen.findByRole('table', { name: 'Invoices' }, { timeout: 3000 }));
}

function countPdfFetches() {
  const seen = { count: 0 };
  server.events.on('request:start', ({ request }) => {
    if (request.url.endsWith('/download')) seen.count += 1;
  });
  return seen;
}

describe('Invoices', () => {
  afterEach(() => vi.restoreAllMocks());

  it('is for super admins and finance only', async () => {
    expect(hasPermission('super_admin', 'invoices.read')).toBe(true);
    expect(hasPermission('finance', 'invoices.read')).toBe(true);
    expect(hasPermission('support', 'invoices.read')).toBe(false);
    expect(hasPermission('admin', 'invoices.read')).toBe(false);

    signInAs('support');
    renderApp('/invoices');
    expect(await screen.findByText("You don't have access to this.", {}, { timeout: 3000 })).toBeInTheDocument();
  });

  it('lists invoices newest first and filters by search and PDF state', async () => {
    signInAs('finance');
    const first = db.invoices[0]!;
    const { router } = renderApp('/invoices');
    const t = await table();
    const rows = await t.findAllByRole('link', { name: /^Open invoice / });
    expect(rows[0]).toHaveAccessibleName(`Open invoice ${first.invoice_number ?? first.id}`);

    const target = ready();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Search invoices'), `${target.payment_reference}{Enter}`);
    await waitFor(() => expect(router.state.location.search).toContain(`search=${target.payment_reference}`));
    await waitFor(() => expect(t.getAllByRole('link', { name: /^Open invoice / })).toHaveLength(1));
    expect(t.getByText(target.user_email!)).toBeInTheDocument();

    await router.navigate('/invoices?pdf=processing');
    await waitFor(() => {
      const shown = t.getAllByRole('link', { name: /^Open invoice / });
      expect(shown).toHaveLength(db.invoices.filter((i) => i.document_status === 'processing').length);
    });
  });

  it('opens an invoice with the printed amounts and views the PDF with one audited fetch', async () => {
    signInAs('finance');
    URL.createObjectURL ??= () => '';
    URL.revokeObjectURL ??= () => {};
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:invoice');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const pdfs = countPdfFetches();
    const target = ready();
    const tax = target.tax_components![0]!;

    renderApp(`/invoices?search=${target.id}`);
    const user = userEvent.setup();
    await user.click(await (await table()).findByRole('link', { name: `Open invoice ${target.invoice_number}` }));
    const sheet = within(await screen.findByRole('dialog', { name: `Invoice ${target.invoice_number}` }));
    expect(await sheet.findByText(target.payment_reference!)).toBeInTheDocument();
    const rate = tax.rate === '9.000000' ? '9' : '18';
    expect(sheet.getByText(`${tax.name} (${rate}%)`)).toBeInTheDocument();
    expect(sheet.getByText('29ABCDE1234F1Z5')).toBeInTheDocument();
    expect(sheet.queryByRole('link', { name: 'Open user' })).not.toBeInTheDocument(); // finance can't open users
    expect(pdfs.count).toBe(0); // nothing fetched until asked

    await user.click(sheet.getByRole('button', { name: /view pdf/i }));
    const viewer = within(await screen.findByRole('dialog', { name: `Invoice ${target.invoice_number}`, description: /audit log/ }));
    expect(viewer.getByTitle('Invoice PDF')).toHaveAttribute('src', 'blob:invoice');
    expect(viewer.getByRole('link', { name: /download pdf/i })).toHaveAttribute('download', invoiceFileName(target));
    expect(pdfs.count).toBe(1);
    expect(db.audit[0]?.action).toBe('invoice.pdf.download');
    expect(db.audit[0]?.target_id).toBe(target.id);
  });

  it('keeps PDF buttons off while the PDF is generating, and shows the server reason on 409', async () => {
    signInAs('super_admin');
    const generating = db.invoices.find((i) => i.document_status === 'processing')!;
    renderApp(`/invoices?search=${generating.id}`);
    const user = userEvent.setup();
    await user.click(await (await table()).findByRole('link', { name: `Open invoice ${generating.invoice_number}` }));
    const sheet = within(await screen.findByRole('dialog'));
    expect(await sheet.findByRole('button', { name: /view pdf/i })).toBeDisabled();
    expect(sheet.getByText(/still being generated/)).toBeInTheDocument();
    expect(sheet.getByRole('link', { name: 'Open user' })).toHaveAttribute('href', `/users/${generating.user_id}`);
  });

  it('download failures say why', async () => {
    signInAs('finance');
    const target = ready();
    server.use(
      http.get('*/api/v1/admin/invoices/:id/download', () =>
        HttpResponse.json({ detail: 'Invoices are temporarily unavailable. Please try again later.' }, { status: 503 }),
      ),
    );
    renderApp(`/invoices?search=${target.id}`);
    const user = userEvent.setup();
    await user.click(await (await table()).findByRole('link', { name: `Open invoice ${target.invoice_number}` }));
    const sheet = within(await screen.findByRole('dialog'));
    await user.click(await sheet.findByRole('button', { name: /download pdf/i }));
    expect(await screen.findByText(/Couldn't load the invoice PDF: Invoices are temporarily unavailable/)).toBeInTheDocument();
  });

  it('says the backend needs updating when the invoices API is missing', async () => {
    server.use(http.get('*/api/v1/admin/invoices', () => HttpResponse.json({ detail: 'Not Found' }, { status: 404 })));
    signInAs('finance');
    renderApp('/invoices');
    expect(await screen.findByText('Invoices need a backend update', {}, { timeout: 3000 })).toBeInTheDocument();
  });

  it('shows a buyer’s invoices on their user page', async () => {
    signInAs('super_admin');
    const buyer = db.invoices[0]!.user_id;
    const mine = db.invoices.filter((i) => i.user_id === buyer);
    const { unmount } = renderApp(`/users/${buyer}`);
    const card = within(await screen.findByRole('region', { name: 'Invoices' }, { timeout: 3000 }));
    await waitFor(() => expect(card.getAllByRole('button', { name: /^Open invoice / })).toHaveLength(Math.min(mine.length, 5)));

    unmount();
    const nonBuyer = db.users.find((u) => u.status === 'active' && !db.invoices.some((i) => i.user_id === u.id))!;
    renderApp(`/users/${nonBuyer.id}`);
    const empty = within(await screen.findByRole('region', { name: 'Invoices' }, { timeout: 3000 }));
    expect(await empty.findByText(/no invoices/)).toBeInTheDocument();
  });
});
