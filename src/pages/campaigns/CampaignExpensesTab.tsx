import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { addExpense, voidExpense, type Campaign, type CampaignExpense } from '@/api/campaigns';
import { useCan } from '@/auth/AuthProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Field } from '@/components/common/Field';
import { Rupees } from '@/components/common/Money';
import { applyServerErrors, toastError } from '@/lib/forms';
import { formatISTDate, istDateString } from '@/lib/format';

const schema = z.object({
  amount: z
    .string()
    .trim()
    .regex(/^\d{1,10}(\.\d{1,2})?$/, 'Rupees, up to 2 decimals')
    .refine((v) => Number(v) > 0, 'More than ₹0'),
  incurred_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick a date'),
  category: z.string().trim().max(40),
  description: z.string().trim().min(1, 'Required').max(255),
});
type Values = z.infer<typeof schema>;

function VoidButton({ campaign, expense, onDone }: { campaign: Campaign; expense: CampaignExpense; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const short = reason.trim().length < 3;
  return (
    <>
      <Button size="sm" variant="subtle" onClick={() => setOpen(true)}>
        Void
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) setReason('');
        }}
        title="Void this expense?"
        description="It stays listed but no longer counts towards the campaign's costs or ROI."
        confirmLabel="Void expense"
        danger
        confirmDisabled={short}
        onConfirm={async () => {
          try {
            await voidExpense(campaign.id, expense.id, reason.trim());
            toast.success('Expense voided.');
            onDone();
          } catch (e) {
            toastError(e, 'Void failed');
            throw e;
          }
        }}
      >
        <Field label="Reason" hint="At least 3 characters; kept in the audit log.">
          <Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={255} />
        </Field>
      </ConfirmDialog>
    </>
  );
}

export function CampaignExpensesTab({ campaign }: { campaign: Campaign }) {
  const qc = useQueryClient();
  const canManage = useCan('marketing.manage');
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['campaigns', 'detail', campaign.id] });
    void qc.invalidateQueries({ queryKey: ['campaigns', 'analytics', campaign.id] });
  };
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { amount: '', incurred_on: istDateString(), category: '', description: '' } });
  const e = form.formState.errors;
  const total = campaign.expenses.filter((x) => !x.voided_at).reduce((t, x) => t + Number(x.amount), 0);

  const submit = form.handleSubmit(async (v) => {
    try {
      await addExpense(campaign.id, { amount: v.amount, incurred_on: v.incurred_on, category: v.category || null, description: v.description });
      toast.success('Expense recorded.');
      form.reset({ amount: '', incurred_on: v.incurred_on, category: '', description: '' });
      refresh();
    } catch (err) {
      applyServerErrors(err, form.setError, ['amount', 'incurred_on', 'category', 'description']);
    }
  });

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>
            Expenses · <Rupees value={total.toFixed(2)} />
          </CardTitle>
          <p className="text-sm text-soft">Money spent on the campaign: printing, influencer fees and so on. Used for net contribution and ROI.</p>
        </CardHeader>
        <CardContent>
          {campaign.expenses.length === 0 ? (
            <p className="text-sm text-soft">No expenses recorded.</p>
          ) : (
            <ul className="divide-y divide-line/50">
              {campaign.expenses.map((x) => (
                <li key={x.id} className={`flex flex-wrap items-center justify-between gap-3 py-3 ${x.voided_at ? 'opacity-60' : ''}`}>
                  <div className="min-w-0">
                    <p className={`font-bold ${x.voided_at ? 'line-through' : ''}`}>{x.description}</p>
                    <p className="text-xs text-soft">
                      {formatISTDate(x.incurred_on)}
                      {x.category && ` · ${x.category}`}
                      {x.voided_at && ` · Voided: ${x.void_reason}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <Rupees value={x.amount} />
                    {canManage && !x.voided_at && <VoidButton campaign={campaign} expense={x} onDone={refresh} />}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {canManage && (
        <Card>
          <CardHeader>
            <CardTitle>Record an expense</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
              {e.root?.server && (
                <p role="alert" className="text-sm text-[#FFB3C1] sm:col-span-2">
                  {e.root.server.message}
                </p>
              )}
              <Field label="Amount (₹)" error={e.amount?.message}>
                <Input {...form.register('amount')} inputMode="decimal" className="tabular" placeholder="12500.00" />
              </Field>
              <Field label="Date" error={e.incurred_on?.message}>
                <Input type="date" {...form.register('incurred_on')} />
              </Field>
              <Field label="Category (optional)" error={e.category?.message}>
                <Input {...form.register('category')} maxLength={40} placeholder="printing" />
              </Field>
              <Field label="Description" error={e.description?.message}>
                <Input {...form.register('description')} maxLength={255} placeholder="5,000 printed tea cups" />
              </Field>
              <div className="sm:col-span-2">
                <Button type="submit" loading={form.formState.isSubmitting}>
                  <Plus /> Add expense
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
