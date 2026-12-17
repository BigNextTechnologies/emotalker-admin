import { useState } from 'react';
import { Link } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { listOfferEvents, listUserOffers, type UserOffer } from '@/api/offers';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, SheetContent } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { DataTable } from '@/components/common/DataTable';
import { Pagination } from '@/components/common/Pagination';
import { ExactTime, RelativeTime } from '@/components/common/DateTime';
import { IdChip } from '@/components/common/CopyButton';
import { Coins, Rupees } from '@/components/common/Money';
import { Pill, type Tone } from '@/components/common/Pill';
import { EmptyState, ErrorState } from '@/components/common/States';
import { humanize } from '@/lib/format';
import { int, str, useUrlState } from '@/lib/urlState';
import { PAGE_SIZES } from '@/components/common/Pagination';
import { UUID_RE } from '@/lib/utils';

const STATUS_TONE: Record<string, Tone> = { active: 'lilac', viewed: 'lilac', clicked: 'marigold', converted: 'lagoon', expired: 'mute', dismissed: 'mute', cancelled: 'mute' };

const urlSchema = { tab: str, page: int(1, { min: 1 }), limit: int(20, { allowed: PAGE_SIZES }), user_id: str, status: str, target_rule: str };

function Events({ offer, onClose }: { offer: UserOffer; onClose: () => void }) {
  const q = useQuery({ queryKey: ['offers', 'events', offer.id], queryFn: ({ signal }) => listOfferEvents(offer.id, signal) });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <SheetContent aria-describedby={undefined}>
        <div className="border-b border-line p-6 pr-14">
          <DialogPrimitive.Title className="font-display text-xl font-bold">{offer.offer_title}</DialogPrimitive.Title>
          <p className="mt-1 text-sm text-soft">Audit trail · <IdChip id={offer.id} /></p>
        </div>
        <div className="p-6">
          {q.isLoading ? (
            <Skeleton className="h-40" />
          ) : q.error ? (
            <ErrorState error={q.error} onRetry={() => q.refetch()} />
          ) : !q.data?.length ? (
            <EmptyState title="No events" />
          ) : (
            <ol className="relative space-y-5 border-l border-line pl-6">
              {q.data.map((ev) => (
                <li key={ev.id} className="relative">
                  <span aria-hidden className="absolute -left-[31px] top-1 size-3 rounded-full border-2 border-surface bg-lilac" />
                  <p className="font-bold">{humanize(ev.event_type)}</p>
                  <p className="text-xs text-soft">
                    <ExactTime value={ev.created_at} /> · by {ev.actor}
                  </p>
                  {Object.keys(ev.details ?? {}).length > 0 && (
                    <pre className="mt-2 overflow-x-auto rounded-control bg-night/60 p-3 font-mono text-xs text-soft">{JSON.stringify(ev.details, null, 2)}</pre>
                  )}
                </li>
              ))}
            </ol>
          )}
        </div>
      </SheetContent>
    </Dialog>
  );
}

export function OffersUserOffers() {
  const [f, set] = useUrlState(urlSchema);
  const [open, setOpen] = useState<UserOffer | null>(null);
  const userId = f.user_id && UUID_RE.test(f.user_id) ? f.user_id : undefined;
  const query = { user_id: userId, status: f.status, target_rule: f.target_rule, page: f.page, limit: f.limit };
  const q = useQuery({ queryKey: ['offers', 'user-offers', query], queryFn: ({ signal }) => listUserOffers(query, signal), placeholderData: keepPreviousData });

  const columns: ColumnDef<UserOffer, unknown>[] = [
    { id: 'title', header: 'Offer', meta: { primary: true }, cell: ({ row }) => <span className="font-bold">{row.original.offer_title}</span> },
    { id: 'user', header: 'User', cell: ({ row }) => <Link onClick={(e) => e.stopPropagation()} to={`/users/${row.original.user_id}`} className="font-bold text-rose hover:underline">Open user</Link> },
    { id: 'rule', header: 'Rule', cell: ({ row }) => humanize(row.original.target_rule) },
    { id: 'status', header: 'Status', cell: ({ row }) => <Pill tone={STATUS_TONE[row.original.status] ?? 'mute'}>{humanize(row.original.status)}</Pill> },
    { id: 'price', header: 'Price', meta: { className: 'text-right' }, cell: ({ row }) => <Rupees value={row.original.discounted_price ?? row.original.original_price} /> },
    { id: 'coins', header: 'Total coins', meta: { className: 'text-right' }, cell: ({ row }) => <Coins value={row.original.total_coins} /> },
    { id: 'generated', header: 'Generated', cell: ({ row }) => <RelativeTime value={row.original.generated_at} /> },
    { id: 'expires', header: 'Expires', cell: ({ row }) => <ExactTime value={row.original.expires_at} /> },
  ];
  const d = q.data;

  return (
    <>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="uo-user">User ID</Label>
          <Input id="uo-user" defaultValue={f.user_id ?? ''} key={f.user_id ?? ''} placeholder="Exact user UUID" onBlur={(e) => set({ user_id: e.target.value.trim() || undefined })} onKeyDown={(e) => e.key === 'Enter' && set({ user_id: e.currentTarget.value.trim() || undefined })} aria-invalid={!!f.user_id && !userId} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="uo-status">Status</Label>
          <Input id="uo-status" defaultValue={f.status ?? ''} key={f.status ?? ''} placeholder="e.g. converted" onBlur={(e) => set({ status: e.target.value.trim() || undefined })} onKeyDown={(e) => e.key === 'Enter' && set({ status: e.currentTarget.value.trim() || undefined })} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="uo-rule">Rule</Label>
          <Input id="uo-rule" defaultValue={f.target_rule ?? ''} key={f.target_rule ?? ''} placeholder="rule key" onBlur={(e) => set({ target_rule: e.target.value.trim() || undefined })} onKeyDown={(e) => e.key === 'Enter' && set({ target_rule: e.currentTarget.value.trim() || undefined })} />
        </div>
      </div>
      <Card>
        <DataTable
          caption="User offers"
          columns={columns}
          data={d?.items}
          isLoading={q.isLoading}
          error={q.error}
          onRetry={() => q.refetch()}
          getRowId={(o) => o.id}
          onRowClick={setOpen}
          rowLabel={(o) => `Show audit trail for ${o.offer_title}`}
          empty={<EmptyState title="No user offers" hint="Offers generated for users show here." />}
        />
        {d && d.items.length > 0 && (
          <Pagination page={d.page} pages={Math.ceil(d.total / d.limit)} total={d.total} limit={f.limit} onPage={(p) => set({ page: p })} onLimit={(l) => set({ limit: l })} />
        )}
      </Card>
      {open && <Events offer={open} onClose={() => setOpen(null)} />}
    </>
  );
}
