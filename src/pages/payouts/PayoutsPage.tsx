import { Banknote, CircleAlert, Flag, PauseCircle, Scale } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/common/PageHeader';
import { Pill } from '@/components/common/Pill';

const PLANNED = [
  { icon: Flag, title: 'Flagged hosts', body: 'Hosts whose earnings need a look before they are paid, with the reason they were flagged.' },
  { icon: PauseCircle, title: 'Withheld earnings', body: 'Hold or release a host’s earnings, always with a written reason that goes to the audit log.' },
  { icon: Banknote, title: 'Payout runs', body: 'Each run with gross amount, TDS deducted and net paid, in ₹, per host and in total.' },
  { icon: CircleAlert, title: 'Failed payouts', body: 'Bank transfers that bounced, with the failure reason and a way to retry.' },
  { icon: Scale, title: 'Reconciliation', body: 'Match what we sent against bank statements so every rupee is accounted for.' },
];

export function PayoutsPage() {
  return (
    <>
      <PageHeader title="Host payouts" description="Paying hosts for their time on calls.">
        <Pill tone="lilac" className="mt-2">Coming soon</Pill>
      </PageHeader>
      <Card className="mb-4 p-5">
        <p className="text-soft">
          Payouts aren't built yet. When they are, this is where finance will review and pay host earnings. All amounts here will be in rupees (₹).
        </p>
      </Card>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {PLANNED.map(({ icon: Icon, title, body }) => (
          <li key={title}>
            <Card className="h-full p-5">
              <span className="mb-3 inline-flex size-10 items-center justify-center rounded-control bg-marigold/[.12] text-marigold"><Icon className="size-5" aria-hidden /></span>
              <h2 className="font-display text-lg font-bold">{title}</h2>
              <p className="mt-1 text-sm text-soft">{body}</p>
            </Card>
          </li>
        ))}
      </ul>
    </>
  );
}
