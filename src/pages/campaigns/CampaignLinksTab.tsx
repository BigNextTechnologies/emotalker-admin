import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Pencil, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { addBatch, changeCode, CODE_RE, updateBatch, USER_CODE_RE, UTM_RE, type Campaign, type CampaignBatch } from '@/api/campaigns';
import { useCan } from '@/auth/AuthProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { ExactTime } from '@/components/common/DateTime';
import { Field } from '@/components/common/Field';
import { EmptyState } from '@/components/common/States';
import { applyServerErrors, toastError } from '@/lib/forms';
import { formatNumber } from '@/lib/format';
import { QrCode } from './QrCode';

const optionalCount = z.preprocess((v) => (v === '' || v == null ? null : v), z.coerce.number().int('Whole numbers only').min(0).nullable());
const batchSchema = z.object({
  name: z.string().trim().min(1, 'Required').max(120),
  utm_content: z.string().trim().regex(UTM_RE, "Letters, digits, '.', '_' and '-' only").max(100),
  distribution_location: z.string().trim().max(200),
  quantity_distributed: optionalCount,
  notes: z.string().trim().max(500),
});
type BatchValues = z.infer<typeof batchSchema>;
const BATCH_FIELDS = ['name', 'utm_content', 'distribution_location', 'quantity_distributed', 'notes'] as const;

function BatchFields({ form, editing }: { form: ReturnType<typeof useForm<BatchValues>>; editing?: boolean }) {
  const { register, formState } = form;
  const e = formState.errors;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Name" error={e.name?.message}>
        <Input {...register('name')} maxLength={120} placeholder="Chennai batch 1" />
      </Field>
      <Field label="Batch tag (utm_content)" hint={editing ? 'Printed in the link, so it cannot change.' : 'Goes into the printed link; cannot change later.'} error={e.utm_content?.message}>
        <Input {...register('utm_content')} maxLength={100} className="font-mono" disabled={editing} placeholder="chennai-batch-1" />
      </Field>
      <Field label="Where it was distributed" error={e.distribution_location?.message}>
        <Input {...register('distribution_location')} maxLength={200} placeholder="T Nagar tea stalls" />
      </Field>
      <Field label="How many were handed out" error={e.quantity_distributed?.message}>
        <Input type="number" inputMode="numeric" className="tabular" {...register('quantity_distributed')} />
      </Field>
      <Field label="Notes" className="sm:col-span-2" error={e.notes?.message}>
        <Input {...register('notes')} maxLength={500} />
      </Field>
    </div>
  );
}

const nullIfEmpty = (v: string) => v || null;

function AddBatch({ campaign, onDone }: { campaign: Campaign; onDone: () => void }) {
  const form = useForm<BatchValues>({
    resolver: zodResolver(batchSchema),
    defaultValues: { name: '', utm_content: '', distribution_location: '', quantity_distributed: null, notes: '' },
  });
  const submit = form.handleSubmit(async (v) => {
    try {
      await addBatch(campaign.id, {
        name: v.name, utm_content: v.utm_content, distribution_location: nullIfEmpty(v.distribution_location),
        quantity_distributed: v.quantity_distributed, notes: nullIfEmpty(v.notes),
      });
      toast.success(`Batch “${v.name}” added with its own link.`);
      form.reset();
      onDone();
    } catch (e) {
      applyServerErrors(e, form.setError, BATCH_FIELDS);
    }
  });
  return (
    <form onSubmit={submit} noValidate className="space-y-3">
      {form.formState.errors.root?.server && (
        <p role="alert" className="text-sm text-[#FFB3C1]">
          {form.formState.errors.root.server.message}
        </p>
      )}
      <BatchFields form={form} />
      <Button type="submit" loading={form.formState.isSubmitting}>
        <Plus /> Add batch
      </Button>
    </form>
  );
}

function EditBatch({ campaign, batch, onDone }: { campaign: Campaign; batch: CampaignBatch; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const form = useForm<BatchValues>({
    resolver: zodResolver(batchSchema),
    values: {
      name: batch.name, utm_content: batch.utm_content, distribution_location: batch.distribution_location ?? '',
      quantity_distributed: batch.quantity_distributed, notes: batch.notes ?? '',
    },
  });
  return (
    <>
      <Button size="sm" variant="subtle" onClick={() => setOpen(true)}>
        <Pencil /> Edit
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={`Edit ${batch.name}`}
        description="The batch tag stays the same because it is printed in the link."
        confirmLabel="Save batch"
        onConfirm={() =>
          new Promise<void>((resolve, reject) => {
            void form.handleSubmit(
              async (v) => {
                try {
                  await updateBatch(campaign.id, batch.id, {
                    name: v.name, distribution_location: nullIfEmpty(v.distribution_location),
                    quantity_distributed: v.quantity_distributed, notes: nullIfEmpty(v.notes),
                  });
                  toast.success('Batch saved.');
                  onDone();
                  resolve();
                } catch (e) {
                  applyServerErrors(e, form.setError, BATCH_FIELDS);
                  reject(e);
                }
              },
              () => reject(new Error('invalid')),
            )();
          })
        }
      >
        <BatchFields form={form} editing />
      </ConfirmDialog>
    </>
  );
}

function ChangeCode({ campaign, onSaved }: { campaign: Campaign; onSaved: (c: Campaign) => void }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const value = code.trim().toUpperCase();
  const invalid = value !== '' && (!CODE_RE.test(value) || USER_CODE_RE.test(value));
  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)}>
        Change code
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) setCode('');
        }}
        title="Change the campaign code?"
        description="The current code stops working right away and is never reused. Links and QR codes already printed stop attributing sign-ups. Referrals made with the old code keep it."
        confirmLabel="Change code"
        danger
        confirmDisabled={invalid}
        onConfirm={async () => {
          try {
            const updated = await changeCode(campaign.id, value || undefined);
            onSaved(updated);
            toast.success(`New code: ${updated.referral_code}. Print new QR codes.`);
          } catch (e) {
            toastError(e, 'Code change failed');
            throw e;
          }
        }}
      >
        <Field label="New code (optional)" hint="Leave empty to generate one." error={invalid ? "3–40 letters, digits, '-' or '_', not shaped like a user's code" : undefined}>
          <Input value={code} onChange={(e) => setCode(e.target.value)} maxLength={40} className="font-mono uppercase" />
        </Field>
      </ConfirmDialog>
    </>
  );
}

export function CampaignLinksTab({ campaign, onSaved }: { campaign: Campaign; onSaved: (c: Campaign) => void }) {
  const qc = useQueryClient();
  const canManage = useCan('marketing.manage');
  const editable = canManage && campaign.status !== 'archived';
  const refresh = () => void qc.invalidateQueries({ queryKey: ['campaigns', 'detail', campaign.id] });
  const retired = campaign.code_history.filter((h) => !h.is_active);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Campaign link</CardTitle>
          <p className="text-sm text-soft">
            Android phones go to Google Play with the code; the app reads it after install. Other devices go to the website.
            {campaign.status !== 'active' && ' Nothing is accepted until the campaign is active.'}
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          {campaign.link ? (
            <QrCode value={campaign.link} filename={`emotalker-${campaign.slug}`} title={campaign.name} />
          ) : (
            <EmptyState title="No code" hint="Give the campaign a code to get a link." />
          )}
          <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4 text-sm">
            <span>
              Code <span className="font-mono font-bold">{campaign.referral_code ?? '—'}</span>
            </span>
            {editable && campaign.code_change_allowed && <ChangeCode campaign={campaign} onSaved={onSaved} />}
            {editable && !campaign.code_change_allowed && <span className="text-xs text-mute">Pause the campaign to change its code.</span>}
          </div>
          {retired.length > 0 && (
            <p className="text-xs text-soft">
              Retired codes (no longer work):{' '}
              {retired.map((h, i) => (
                <span key={h.code}>
                  {i > 0 && ', '}
                  <span className="font-mono">{h.code}</span>
                  {h.retired_at && (
                    <>
                      {' '}
                      (<ExactTime value={h.retired_at} />)
                    </>
                  )}
                </span>
              ))}
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Print batches</CardTitle>
          <p className="text-sm text-soft">Each batch gets its own link and QR code, so you can compare where sign-ups came from.</p>
        </CardHeader>
        <CardContent className="space-y-6">
          {campaign.batches.length === 0 && <p className="text-sm text-soft">No batches yet.</p>}
          {campaign.batches.map((b) => (
            <div key={b.id} className="space-y-3 border-b border-line pb-6 last:border-0">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-bold">{b.name}</p>
                  <p className="text-xs text-soft">
                    <span className="font-mono">{b.utm_content}</span>
                    {b.distribution_location && ` · ${b.distribution_location}`}
                    {b.quantity_distributed != null && ` · ${formatNumber(b.quantity_distributed)} handed out`}
                  </p>
                  {b.notes && <p className="text-xs text-mute">{b.notes}</p>}
                </div>
                {editable && <EditBatch campaign={campaign} batch={b} onDone={refresh} />}
              </div>
              {b.link && <QrCode value={b.link} filename={`emotalker-${campaign.slug}-${b.utm_content}`} title={`${campaign.name} · ${b.name}`} size={140} />}
            </div>
          ))}
          {editable && (
            <div className="rounded-control border border-line p-4">
              <h3 className="mb-3 font-bold">Add a batch</h3>
              <AddBatch campaign={campaign} onDone={refresh} />
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
