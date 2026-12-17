import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { toast } from 'sonner';
import { listCampaigns, updateCampaign, type Campaign } from '@/api/offers';
import { useCan } from '@/auth/AuthProvider';
import { Card } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { DataTable } from '@/components/common/DataTable';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Coins, Rupees } from '@/components/common/Money';
import { Pill } from '@/components/common/Pill';
import { EmptyState } from '@/components/common/States';
import { humanize } from '@/lib/format';
import { toastError } from '@/lib/forms';

function CampaignSwitch({ c }: { c: Campaign }) {
  const qc = useQueryClient();
  const [confirming, setConfirming] = useState<boolean | null>(null);
  return (
    <>
      <Switch checked={c.is_active} aria-label={`${c.title} active`} onCheckedChange={setConfirming} />
      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(o) => !o && setConfirming(null)}
        danger={confirming === false}
        title={confirming ? `Turn on "${c.title}"?` : `Turn off "${c.title}"?`}
        confirmLabel={confirming ? 'Turn on' : 'Turn off'}
        description={confirming ? 'New offers can be generated from this campaign again.' : 'No new offers will be generated for it, and its open offers are cancelled.'}
        onConfirm={async () => {
          try {
            await updateCampaign(c.id, { is_active: !!confirming });
            toast.success(confirming ? 'Campaign turned on.' : 'Campaign turned off.');
            await qc.invalidateQueries({ queryKey: ['offers'] });
          } catch (e) {
            toastError(e, 'Update failed');
            throw e;
          }
        }}
      />
    </>
  );
}

export function OffersCampaigns() {
  const canManage = useCan('offers.manage');
  const q = useQuery({ queryKey: ['offers', 'campaigns'], queryFn: ({ signal }) => listCampaigns({}, signal) });
  const columns: ColumnDef<Campaign, unknown>[] = [
    {
      id: 'title',
      header: 'Campaign',
      meta: { primary: true },
      cell: ({ row }) => (
        <div>
          <p className="font-bold">{row.original.title}</p>
          <p className="text-xs text-soft">{row.original.description}</p>
        </div>
      ),
    },
    { id: 'rule', header: 'Rule', cell: ({ row }) => humanize(row.original.target_rule) },
    { id: 'type', header: 'Type', cell: ({ row }) => humanize(row.original.offer_type) },
    { id: 'price', header: 'Price', meta: { className: 'text-right' }, cell: ({ row }) => (
      <span className="tabular">
        {row.original.discounted_price ? (
          <>
            <Rupees value={row.original.discounted_price} /> <s className="text-mute"><Rupees value={row.original.original_price} className="font-normal" /></s>
          </>
        ) : (
          <Rupees value={row.original.original_price} />
        )}
      </span>
    ) },
    { id: 'bonus', header: 'Bonus', meta: { className: 'text-right' }, cell: ({ row }) => <Coins value={row.original.bonus_coins} /> },
    {
      id: 'active',
      header: 'Active',
      cell: ({ row }) => (canManage ? <CampaignSwitch c={row.original} /> : <Pill tone={row.original.is_active ? 'lagoon' : 'mute'}>{row.original.is_active ? 'On' : 'Off'}</Pill>),
    },
  ];
  return (
    <Card>
      <DataTable caption="Campaigns" columns={columns} data={q.data} isLoading={q.isLoading} error={q.error} onRetry={() => q.refetch()} getRowId={(c) => c.id} empty={<EmptyState title="No campaigns" />} />
    </Card>
  );
}
