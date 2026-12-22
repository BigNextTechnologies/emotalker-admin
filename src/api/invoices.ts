/**
 * Customer invoices for coin purchases (/api/v1/admin/invoices). Read-only: invoices are
 * financial records. Every PDF download is written to the admin audit log on the server.
 */
import { apiFetch } from './client';
import type { QueryOf, Schemas } from './types';

export type Invoice = Schemas['AdminInvoiceSummary'];
export type InvoiceDetail = Schemas['AdminInvoiceDetail'];
export type InvoiceStatus = Invoice['status'];
export type InvoiceDocumentStatus = NonNullable<Invoice['document_status']>;
export type InvoiceListQuery = QueryOf<'/api/v1/admin/invoices', 'get'>;

export const INVOICE_STATUSES: InvoiceStatus[] = ['issued', 'pending', 'review_required', 'failed'];
export const INVOICE_DOCUMENT_STATUSES: InvoiceDocumentStatus[] = ['ready', 'processing', 'pending', 'failed'];

const base = '/api/v1/admin/invoices';

export async function listInvoices(query: InvoiceListQuery, signal?: AbortSignal): Promise<Schemas['AdminInvoiceListData']> {
  const res = await apiFetch<Schemas['AdminInvoiceListResponse']>(base, { query, signal });
  return res.data;
}

export async function getInvoice(id: string, signal?: AbortSignal): Promise<InvoiceDetail> {
  const res = await apiFetch<Schemas['AdminInvoiceDetailResponse']>(`${base}/${id}`, { signal });
  return res.data;
}

/** The archived PDF. Each call is written to the audit log, so fetch it only on request. */
export async function getInvoicePdf(id: string): Promise<Blob> {
  const res = await apiFetch<Response>(`${base}/${id}/download`, { raw: true });
  return res.blob();
}

/** Same name the backend sends in Content-Disposition. */
export function invoiceFileName(invoice: Pick<Invoice, 'id' | 'invoice_number'>): string {
  const stem = (invoice.invoice_number ?? '').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^[-_]+|[-_]+$/g, '');
  return `${stem || `invoice-${invoice.id}`}.pdf`;
}
