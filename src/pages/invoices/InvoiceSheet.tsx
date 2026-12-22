import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Download, Eye } from 'lucide-react';
import { getInvoice, getInvoicePdf, invoiceFileName, type InvoiceDetail, type InvoiceDocumentStatus, type InvoiceStatus } from '@/api/invoices';
import { Can } from '@/auth/Can';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, SheetContent } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { IdChip } from '@/components/common/CopyButton';
import { ExactTime } from '@/components/common/DateTime';
import { Coins, Rupees } from '@/components/common/Money';
import { Pill, type Tone } from '@/components/common/Pill';
import { ErrorState } from '@/components/common/States';
import { humanize } from '@/lib/format';
import { toastError } from '@/lib/forms';

const STATUS: Record<InvoiceStatus, { tone: Tone; label: string }> = {
  issued: { tone: 'lagoon', label: 'Issued' },
  pending: { tone: 'lilac', label: 'Pending' },
  review_required: { tone: 'marigold', label: 'Needs review' },
  failed: { tone: 'rose', label: 'Failed' },
};

const DOCUMENT: Record<InvoiceDocumentStatus, { tone: Tone; label: string }> = {
  ready: { tone: 'lagoon', label: 'Ready' },
  processing: { tone: 'lilac', label: 'Generating' },
  pending: { tone: 'lilac', label: 'Queued' },
  failed: { tone: 'rose', label: 'Failed' },
};

export function invoiceStatusLabel(status: InvoiceStatus): string {
  return STATUS[status]?.label ?? humanize(status);
}

export function documentStatusLabel(status: InvoiceDocumentStatus): string {
  return DOCUMENT[status]?.label ?? humanize(status);
}

export function InvoiceStatusPill({ status }: { status: InvoiceStatus }) {
  const s = STATUS[status] ?? { tone: 'mute' as Tone, label: humanize(status) };
  return <Pill tone={s.tone}>{s.label}</Pill>;
}

export function DocumentStatusPill({ status }: { status: InvoiceDocumentStatus | null | undefined }) {
  if (!status) return <Pill tone="mute">Not queued</Pill>;
  const s = DOCUMENT[status] ?? { tone: 'mute' as Tone, label: humanize(status) };
  return <Pill tone={s.tone}>{s.label}</Pill>;
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-line/50 py-2 last:border-0">
      <dt className="text-sm text-soft">{label}</dt>
      <dd className="min-w-0 break-words text-right text-sm">{children ?? <span className="text-mute">—</span>}</dd>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-6">
      <h3 className="mb-1 text-xs font-bold uppercase tracking-wide text-mute">{title}</h3>
      <dl>{children}</dl>
    </section>
  );
}

type Snapshot = Record<string, unknown> | null | undefined;

const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value : null);
const lines = (value: unknown): string | null => (Array.isArray(value) ? value.filter((v) => typeof v === 'string' && v.trim()).join(', ') || null : text(value));
function stateName(value: unknown): string | null {
  if (!value || typeof value !== 'object') return text(value);
  const s = value as { name?: unknown; code?: unknown };
  const name = text(s.name);
  const code = text(s.code) ?? (typeof s.code === 'number' ? String(s.code) : null);
  return name && code ? `${name} (${code})` : name ?? code;
}
const asNumberText = (value: unknown): string | null => (typeof value === 'number' ? String(value) : text(value));

/** "18.000000" → "18". Rates are percentages as the backend stored them. */
function percent(value: unknown): string | null {
  const raw = asNumberText(value);
  if (raw === null) return null;
  return raw.includes('.') ? raw.replace(/0+$/, '').replace(/\.$/, '') : raw;
}

/** View or download the archived PDF. Fetched once per open sheet: every fetch is audited. */
function PdfActions({ invoice }: { invoice: InvoiceDetail }) {
  const [url, setUrl] = useState<string | null>(null);
  const [viewing, setViewing] = useState(false);
  const pending = useRef<'view' | 'download'>('view');
  const fileName = invoiceFileName(invoice);
  const available = invoice.status === 'issued' && invoice.document_status === 'ready';

  const save = (href: string) => {
    const a = document.createElement('a');
    a.href = href;
    a.download = fileName;
    a.click();
  };
  const pdf = useMutation({
    mutationFn: () => getInvoicePdf(invoice.id),
    onSuccess: (blob) => {
      const href = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
      setUrl(href);
      if (pending.current === 'view') setViewing(true);
      else save(href);
    },
    onError: (e) => toastError(e, "Couldn't load the invoice PDF"),
  });
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);

  const run = (action: 'view' | 'download') => {
    if (url) {
      if (action === 'view') setViewing(true);
      else save(url);
      return;
    }
    pending.current = action;
    pdf.mutate();
  };

  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => run('view')} disabled={!available || pdf.isPending}>
          <Eye /> View PDF
        </Button>
        <Button size="sm" variant="ghost" onClick={() => run('download')} disabled={!available || pdf.isPending}>
          <Download /> Download PDF
        </Button>
      </div>
      {!available && (
        <p className="mt-2 text-xs text-soft">
          {invoice.status !== 'issued' ? 'There is no PDF until the invoice is issued.' : 'The PDF is still being generated. Try again in a few minutes.'}
        </p>
      )}
      <Dialog open={viewing && url !== null} onOpenChange={(o) => !o && setViewing(false)}>
        <DialogContent className="flex h-[calc(100dvh-32px)] max-w-4xl flex-col">
          <DialogHeader>
            <DialogTitle>Invoice {invoice.invoice_number}</DialogTitle>
            <DialogDescription>The PDF sent to the customer. It has their billing details: don't share it outside the team. This view is in the audit log.</DialogDescription>
          </DialogHeader>
          {url && (
            <>
              <iframe title="Invoice PDF" src={url} className="min-h-0 w-full flex-1 rounded-control border border-line bg-white" />
              <div className="mt-3 flex justify-end">
                <Button asChild variant="ghost" size="sm">
                  <a href={url} download={fileName}>
                    <Download /> Download PDF
                  </a>
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function Details({ invoice }: { invoice: InvoiceDetail }) {
  const seller: Snapshot = invoice.seller;
  const buyer: Snapshot = invoice.buyer;
  return (
    <>
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <InvoiceStatusPill status={invoice.status} />
        <span className="text-sm text-soft">PDF</span>
        <DocumentStatusPill status={invoice.document_status} />
      </div>
      <div className="mb-6">
        <PdfActions invoice={invoice} />
      </div>

      <Section title="Payment">
        <Row label="Total paid">
          <Rupees value={invoice.total_amount} />
        </Row>
        <Row label="Issued">{invoice.issued_at ? <ExactTime value={invoice.issued_at} /> : null}</Row>
        <Row label="Paid">{invoice.paid_at ? <ExactTime value={invoice.paid_at} /> : null}</Row>
        <Row label="Provider">{invoice.payment_provider ? humanize(invoice.payment_provider) : null}</Row>
        <Row label="Payment ID">{invoice.payment_reference ? <span className="font-mono text-xs">{invoice.payment_reference}</span> : null}</Row>
        <Row label="Purchase">
          <IdChip id={invoice.purchase_id} />
        </Row>
      </Section>

      <Section title="Customer">
        <Row label="Name">{text(buyer?.name) ?? invoice.user_name}</Row>
        <Row label="Email">{text(buyer?.email) ?? invoice.user_email}</Row>
        <Row label="Billing address">{lines(buyer?.billing_address)}</Row>
        <Row label="Billing state">{stateName(buyer?.billing_state)}</Row>
        <Row label="GSTIN">{text(buyer?.gstin)}</Row>
        <Row label="App user">
          <IdChip id={invoice.user_id} />
          <Can permission="users.read">
            {' '}
            <Link to={`/users/${invoice.user_id}`} className="font-bold text-rose hover:underline">
              Open user
            </Link>
          </Can>
        </Row>
      </Section>

      <Section title="Coins">
        <Row label="Purchased">
          <Coins value={invoice.purchased_coins} />
        </Row>
        <Row label="Package bonus">
          <Coins value={invoice.package_bonus_coins} />
        </Row>
        <Row label="Offer bonus">
          <Coins value={invoice.offer_bonus_coins} />
        </Row>
        <Row label="Total credited">
          <Coins value={invoice.total_credited_coins} />
        </Row>
      </Section>

      <Section title="Amounts">
        <Row label="Package price">
          <Rupees value={invoice.original_amount} />
        </Row>
        <Row label="Taxable value">
          <Rupees value={invoice.taxable_amount} />
        </Row>
        {(invoice.tax_components ?? []).map((tax, i) => {
          const name = text(tax.name) ?? 'Tax';
          const rate = percent(tax.rate);
          return (
            <Row key={`${name}-${i}`} label={rate ? `${name} (${rate}%)` : name}>
              <Rupees value={asNumberText(tax.amount)} />
            </Row>
          );
        })}
        <Row label="Total tax">
          <Rupees value={invoice.total_tax} />
        </Row>
        <Row label="Total">
          <Rupees value={invoice.total_amount} />
        </Row>
        <Row label="Place of supply">{stateName(invoice.place_of_supply)}</Row>
      </Section>

      <Section title="Seller">
        <Row label="Legal name">{text(seller?.legal_name)}</Row>
        <Row label="GSTIN">{text(seller?.gstin) ? <span className="font-mono text-xs">{text(seller?.gstin)}</span> : null}</Row>
        <Row label="State">{stateName(seller?.state)}</Row>
      </Section>
    </>
  );
}

/** One invoice, read-only, in a side panel. */
export function InvoiceSheet({ invoiceId, onClose }: { invoiceId: string; onClose: () => void }) {
  const q = useQuery({ queryKey: ['invoices', 'detail', invoiceId], queryFn: ({ signal }) => getInvoice(invoiceId, signal) });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <SheetContent aria-describedby={undefined} className="sm:max-w-xl">
        <div className="border-b border-line p-6 pr-14">
          <DialogPrimitive.Title className="font-display text-xl font-bold">
            {q.data?.invoice_number ? `Invoice ${q.data.invoice_number}` : 'Invoice'}
          </DialogPrimitive.Title>
          <p className="mt-1 text-sm text-soft">
            <IdChip id={invoiceId} />
          </p>
        </div>
        <div className="p-6">
          {q.isLoading ? (
            <Skeleton className="h-64" />
          ) : q.error ? (
            <ErrorState error={q.error} onRetry={() => q.refetch()} />
          ) : q.data ? (
            <Details invoice={q.data} />
          ) : null}
        </div>
      </SheetContent>
    </Dialog>
  );
}
