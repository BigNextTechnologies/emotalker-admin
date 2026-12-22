import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { INVOICE_DOCUMENT_STATUSES, INVOICE_STATUSES, listInvoices, type Invoice, type InvoiceDocumentStatus, type InvoiceStatus } from '@/api/invoices';
import { isApiError } from '@/api/errors';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DataTable } from '@/components/common/DataTable';
import { ExactTime } from '@/components/common/DateTime';
import { Coins, Rupees } from '@/components/common/Money';
import { PageHeader } from '@/components/common/PageHeader';
import { PAGE_SIZES, Pagination } from '@/components/common/Pagination';
import { EmptyState } from '@/components/common/States';
import { istDayEnd, istDayStart } from '@/lib/format';
import { date, int, oneOf, str, useUrlState } from '@/lib/urlState';
import { DocumentStatusPill, documentStatusLabel, InvoiceSheet, InvoiceStatusPill, invoiceStatusLabel } from './InvoiceSheet';

const ALL = '__all';

const urlSchema = {
  page: int(1, { min: 1 }),
  limit: int(20, { allowed: PAGE_SIZES }),
  search: str,
  status: oneOf(INVOICE_STATUSES),
  pdf: oneOf(INVOICE_DOCUMENT_STATUSES),
  from: date,
  to: date,
};

const columns: ColumnDef<Invoice, unknown>[] = [
  {
    id: 'number',
    header: 'Invoice',
    meta: { primary: true },
    cell: ({ row }) => (
      <div className="min-w-0">
        <p className="font-mono font-bold">{row.original.invoice_number ?? <span className="font-sans text-mute">Not issued</span>}</p>
        <p className="truncate font-mono text-xs text-soft">{row.original.payment_reference}</p>
      </div>
    ),
  },
  {
    id: 'customer',
    header: 'Customer',
    cell: ({ row }) => (
      <div className="min-w-0">
        <p className="font-bold">{row.original.user_name || 'No name'}</p>
        <p className="truncate text-xs text-soft">{row.original.user_email}</p>
      </div>
    ),
  },
  { id: 'total', header: 'Total', meta: { className: 'text-right' }, cell: ({ row }) => <Rupees value={row.original.total_amount} /> },
  { id: 'coins', header: 'Coins', meta: { hideOnMobile: true }, cell: ({ row }) => <Coins value={row.original.total_credited_coins} /> },
  { id: 'status', header: 'Status', cell: ({ row }) => <InvoiceStatusPill status={row.original.status} /> },
  { id: 'pdf', header: 'PDF', meta: { hideOnMobile: true }, cell: ({ row }) => <DocumentStatusPill status={row.original.document_status} /> },
  { id: 'date', header: 'Issued', meta: { hideOnMobile: true }, cell: ({ row }) => <ExactTime value={row.original.issued_at ?? row.original.created_at} /> },
];

export function InvoicesPage() {
  const [f, set] = useUrlState(urlSchema);
  const [open, setOpen] = useState<string | null>(null);
  const query = {
    search: f.search,
    status: f.status,
    document_status: f.pdf,
    date_from: f.from ? istDayStart(f.from) : undefined,
    date_to: f.to ? istDayEnd(f.to) : undefined,
    page: f.page,
    page_size: f.limit,
  };
  const q = useQuery({ queryKey: ['invoices', 'list', query], queryFn: ({ signal }) => listInvoices(query, signal), placeholderData: keepPreviousData });
  const d = q.data;
  // The list route never answers 404, so a 404 means the API predates it.
  const notDeployed = isApiError(q.error) && q.error.status === 404;
  const filtered = Boolean(f.search || f.status || f.pdf || f.from || f.to);

  return (
    <>
      <PageHeader title="Invoices" description="Tax invoices for customers’ coin purchases, exactly as issued. Read-only. Amounts in rupees." />
      {notDeployed ? (
        <Card>
          <EmptyState
            title="Invoices need a backend update"
            hint={
              <>
                The API at this address doesn't have <span className="font-mono">/api/v1/admin/invoices</span> yet. It's on backend branch{' '}
                <span className="font-mono">feat/admin-invoices</span>; this page starts working once that's merged and deployed.
              </>
            }
          />
        </Card>
      ) : (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_180px_180px_150px_150px]">
            <div className="space-y-1.5">
              <Label htmlFor="inv-search">Search invoices</Label>
              <Input
                id="inv-search"
                type="search"
                defaultValue={f.search ?? ''}
                key={f.search ?? ''}
                placeholder="Invoice number, payment ID, email, name or ID"
                onBlur={(e) => set({ search: e.target.value.trim() || undefined })}
                onKeyDown={(e) => e.key === 'Enter' && set({ search: e.currentTarget.value.trim() || undefined })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="inv-status">Status</Label>
              <Select value={f.status ?? ALL} onValueChange={(v) => set({ status: v === ALL ? undefined : (v as InvoiceStatus) })}>
                <SelectTrigger id="inv-status" aria-label="Status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>Any status</SelectItem>
                  {INVOICE_STATUSES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {invoiceStatusLabel(s)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="inv-pdf">PDF</Label>
              <Select value={f.pdf ?? ALL} onValueChange={(v) => set({ pdf: v === ALL ? undefined : (v as InvoiceDocumentStatus) })}>
                <SelectTrigger id="inv-pdf" aria-label="PDF">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>Any PDF state</SelectItem>
                  {INVOICE_DOCUMENT_STATUSES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {documentStatusLabel(s)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="inv-from">From</Label>
              <Input id="inv-from" type="date" value={f.from ?? ''} max={f.to} onChange={(e) => set({ from: e.target.value || undefined })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="inv-to">To</Label>
              <Input id="inv-to" type="date" value={f.to ?? ''} min={f.from} onChange={(e) => set({ to: e.target.value || undefined })} />
            </div>
          </div>
          <Card>
            <DataTable
              caption="Invoices"
              columns={columns}
              data={d?.items}
              isLoading={q.isLoading}
              error={q.error}
              onRetry={() => q.refetch()}
              getRowId={(i) => i.id}
              onRowClick={(i) => setOpen(i.id)}
              rowLabel={(i) => `Open invoice ${i.invoice_number ?? i.id}`}
              empty={
                <EmptyState
                  title="No invoices"
                  hint={filtered ? 'No invoice matches these filters.' : 'Invoices show here once customers buy coins.'}
                />
              }
            />
            {d && d.items.length > 0 && (
              <Pagination page={d.pagination.page} pages={d.pagination.total_pages} total={d.pagination.total} limit={f.limit} onPage={(p) => set({ page: p })} onLimit={(l) => set({ limit: l })} />
            )}
          </Card>
        </>
      )}
      {open && <InvoiceSheet invoiceId={open} onClose={() => setOpen(null)} />}
      <p className="mt-6 text-xs text-mute">
        Invoices are issued automatically after a payment and can't be edited here. Viewing or downloading a PDF is recorded in the audit log, because invoices carry the
        customer's name, email and billing address.
      </p>
    </>
  );
}
