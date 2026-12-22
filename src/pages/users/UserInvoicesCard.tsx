import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { listInvoices } from '@/api/invoices';
import { isApiError } from '@/api/errors';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ExactTime } from '@/components/common/DateTime';
import { Rupees } from '@/components/common/Money';
import { ErrorState } from '@/components/common/States';
import { formatNumber } from '@/lib/format';
import { InvoiceSheet, InvoiceStatusPill } from '@/pages/invoices/InvoiceSheet';

const SHOWN = 5;

/** The user's latest coin-purchase invoices; opens one in the invoice side panel. */
export function UserInvoicesCard({ userId }: { userId: string }) {
  const [open, setOpen] = useState<string | null>(null);
  const query = { user_id: userId, page: 1, page_size: SHOWN };
  const q = useQuery({ queryKey: ['invoices', 'list', query], queryFn: ({ signal }) => listInvoices(query, signal) });
  const d = q.data;
  const total = d?.pagination.total ?? 0;

  return (
    <Card role="region" aria-label="Invoices">
      <CardHeader>
        <CardTitle>Invoices</CardTitle>
        {total > SHOWN && (
          <Link to={`/invoices?search=${userId}`} className="text-sm font-bold text-rose hover:underline">
            See all {formatNumber(total)}
          </Link>
        )}
      </CardHeader>
      <CardContent>
        {q.isLoading ? (
          <Skeleton className="h-20" />
        ) : isApiError(q.error) && q.error.status === 404 ? (
          <p className="text-sm text-soft">Invoices need a backend update that isn't deployed yet (GET /api/v1/admin/invoices).</p>
        ) : q.error ? (
          <ErrorState error={q.error} onRetry={() => q.refetch()} className="py-6" />
        ) : !d || d.items.length === 0 ? (
          <p className="text-sm text-soft">This user hasn't bought coins, so there are no invoices.</p>
        ) : (
          <ul className="divide-y divide-line/50">
            {d.items.map((invoice) => (
              <li key={invoice.id}>
                <button
                  type="button"
                  onClick={() => setOpen(invoice.id)}
                  className="flex w-full items-center justify-between gap-4 py-2 text-left hover:bg-line/20"
                  aria-label={`Open invoice ${invoice.invoice_number ?? invoice.id}`}
                >
                  <span className="min-w-0">
                    <span className="block font-mono text-sm font-bold">{invoice.invoice_number ?? 'Not issued'}</span>
                    <span className="block text-xs text-soft">
                      <ExactTime value={invoice.issued_at ?? invoice.created_at} />
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-3">
                    <Rupees value={invoice.total_amount} />
                    <InvoiceStatusPill status={invoice.status} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      {open && <InvoiceSheet invoiceId={open} onClose={() => setOpen(null)} />}
    </Card>
  );
}
