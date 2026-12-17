import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Pencil } from 'lucide-react';
import { toast } from 'sonner';
import { listRules, updateRule, type OfferRule, type OfferRuleUpdate } from '@/api/offers';
import { useCan } from '@/auth/AuthProvider';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Textarea } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Dialog, SheetContent } from '@/components/ui/dialog';
import { DataTable } from '@/components/common/DataTable';
import { Field } from '@/components/common/Field';
import { Pill } from '@/components/common/Pill';
import { RelativeTime } from '@/components/common/DateTime';
import { EmptyState } from '@/components/common/States';
import { formatNumber, humanize } from '@/lib/format';
import { applyServerErrors } from '@/lib/forms';
import { UUID_RE } from '@/lib/utils';

// Limits mirror OfferRuleUpdate in app/schemas/offer.py.
const num = (min: number, max: number, int = true) =>
  z.coerce
    .number({ invalid_type_error: 'Enter a number' })
    .min(min, `At least ${min}`)
    .max(max, `At most ${max}`)
    .refine((v) => !int || Number.isInteger(v), 'Whole numbers only');

const schema = z.object({
  is_enabled: z.boolean(),
  priority: num(0, 1000),
  bonus_percentage: num(0, 200, false),
  discount_percentage: num(0, 90, false),
  max_bonus_coins: z.union([z.literal(''), num(1, 1_000_000)]),
  validity_minutes: num(5, 43200),
  cooldown_hours: num(0, 8760),
  eligible_package_ids: z.string().refine(
    (s) => s.split(/[\s,]+/).filter(Boolean).every((id) => UUID_RE.test(id)),
    'One package UUID per line',
  ),
  thresholds: z.string().refine((s) => {
    try {
      const v = JSON.parse(s || '{}');
      return v !== null && typeof v === 'object' && !Array.isArray(v);
    } catch {
      return false;
    }
  }, 'Must be a JSON object'),
  title_template: z.string().max(150, 'At most 150 characters'),
  description_template: z.string().max(500, 'At most 500 characters'),
});
type Values = z.infer<typeof schema>;

function toValues(r: OfferRule): Values {
  return {
    is_enabled: r.is_enabled,
    priority: r.priority,
    bonus_percentage: Number(r.bonus_percentage),
    discount_percentage: Number(r.discount_percentage),
    max_bonus_coins: r.max_bonus_coins ?? '',
    validity_minutes: r.validity_minutes,
    cooldown_hours: r.cooldown_hours,
    eligible_package_ids: (r.eligible_package_ids ?? []).join('\n'),
    thresholds: JSON.stringify(r.thresholds ?? {}, null, 2),
    title_template: r.title_template ?? '',
    description_template: r.description_template ?? '',
  };
}

/** Builds a minimal PATCH: only changed fields, using the clear_* flags to remove values. */
export function buildRulePatch(rule: OfferRule, v: Values): OfferRuleUpdate {
  const init = toValues(rule);
  const body: OfferRuleUpdate = { clear_max_bonus_coins: false, clear_templates: false };
  if (v.is_enabled !== init.is_enabled) body.is_enabled = v.is_enabled;
  for (const k of ['priority', 'bonus_percentage', 'discount_percentage', 'validity_minutes', 'cooldown_hours'] as const) {
    if (v[k] !== init[k]) (body as Record<string, unknown>)[k] = v[k];
  }
  if (v.max_bonus_coins !== init.max_bonus_coins) {
    if (v.max_bonus_coins === '') body.clear_max_bonus_coins = true;
    else body.max_bonus_coins = v.max_bonus_coins;
  }
  const ids = v.eligible_package_ids.split(/[\s,]+/).filter(Boolean);
  if (ids.join('\n') !== init.eligible_package_ids) body.eligible_package_ids = ids;
  const thresholds = JSON.parse(v.thresholds || '{}') as Record<string, unknown>;
  const changed: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(thresholds)) {
    if (JSON.stringify(val) !== JSON.stringify(rule.thresholds?.[k])) changed[k] = val;
  }
  if (Object.keys(changed).length) body.thresholds = changed;
  const tChanged = v.title_template !== init.title_template;
  const dChanged = v.description_template !== init.description_template;
  if (tChanged || dChanged) {
    if (!v.title_template && !v.description_template) body.clear_templates = true;
    else {
      if (tChanged) body.title_template = v.title_template;
      if (dChanged) body.description_template = v.description_template;
    }
  }
  return body;
}

function RuleDrawer({ rule, onClose }: { rule: OfferRule; onClose: () => void }) {
  const qc = useQueryClient();
  const canManage = useCan('offers.manage');
  const { register, handleSubmit, setError, watch, setValue, formState } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: toValues(rule) });
  const onSubmit = handleSubmit(async (v) => {
    const body = buildRulePatch(rule, v);
    if (Object.keys(body).length === 2 && !body.clear_max_bonus_coins && !body.clear_templates) {
      onClose();
      return;
    }
    try {
      await updateRule(rule.rule_key, body);
      await qc.invalidateQueries({ queryKey: ['offers', 'rules'] });
      toast.success(`Rule "${humanize(rule.rule_key)}" saved.`);
      onClose();
    } catch (e) {
      applyServerErrors(e, setError, Object.keys(schema.shape));
    }
  });
  const e = formState.errors;
  return (
    <Dialog open onOpenChange={(o) => !o && !formState.isSubmitting && onClose()}>
      <SheetContent aria-describedby={undefined}>
        <form onSubmit={onSubmit} noValidate className="flex min-h-full flex-col">
          <div className="border-b border-line p-6 pr-14">
            <DialogPrimitive.Title className="font-display text-xl font-bold">{humanize(rule.rule_key)}</DialogPrimitive.Title>
            <p className="font-mono text-xs text-soft">{rule.rule_key}</p>
          </div>
          <fieldset disabled={!canManage} className="flex-1 space-y-4 p-6">
            {e.root?.server && (
              <p role="alert" className="rounded-control border border-rose/40 bg-rose/[.12] px-3 py-2 text-sm text-[#FFB3C1]">{e.root.server.message}</p>
            )}
            <div className="flex items-center justify-between rounded-control border border-line px-4 py-3">
              <label htmlFor="rule-enabled" className="font-bold">Rule enabled</label>
              <Switch id="rule-enabled" checked={watch('is_enabled')} onCheckedChange={(v) => setValue('is_enabled', v, { shouldDirty: true })} />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Priority" hint="0–1000, higher wins" error={e.priority?.message}><Input type="number" {...register('priority')} /></Field>
              <Field label="Bonus %" hint="0–200" error={e.bonus_percentage?.message}><Input type="number" step="any" {...register('bonus_percentage')} /></Field>
              <Field label="Discount %" hint="0–90" error={e.discount_percentage?.message}><Input type="number" step="any" {...register('discount_percentage')} /></Field>
              <Field label="Max bonus coins" hint="Empty = use the global cap" error={e.max_bonus_coins?.message}><Input type="number" {...register('max_bonus_coins')} /></Field>
              <Field label="Valid for (minutes)" hint="5 minutes to 30 days" error={e.validity_minutes?.message}><Input type="number" {...register('validity_minutes')} /></Field>
              <Field label="Cooldown (hours)" hint="0–8760" error={e.cooldown_hours?.message}><Input type="number" {...register('cooldown_hours')} /></Field>
            </div>
            <Field label="Eligible package IDs" hint="One UUID per line. Empty = every active package." error={e.eligible_package_ids?.message}>
              <Textarea className="font-mono text-xs" {...register('eligible_package_ids')} />
            </Field>
            <Field label="Thresholds (JSON)" hint="Only changed keys are sent. Unknown keys are rejected by the server." error={e.thresholds?.message}>
              <Textarea className="min-h-40 font-mono text-xs" spellCheck={false} {...register('thresholds')} />
            </Field>
            <Field label="Title template" hint="Empty both templates to go back to the default localized text." error={e.title_template?.message}>
              <Input maxLength={150} {...register('title_template')} />
            </Field>
            <Field label="Description template" error={e.description_template?.message}>
              <Textarea maxLength={500} {...register('description_template')} />
            </Field>
          </fieldset>
          <div className="sticky bottom-0 flex justify-end gap-2 border-t border-line bg-surface p-4">
            <Button type="button" onClick={onClose} disabled={formState.isSubmitting}>{canManage ? 'Cancel' : 'Close'}</Button>
            {canManage && <Button type="submit" variant="primary" loading={formState.isSubmitting}>Save rule</Button>}
          </div>
        </form>
      </SheetContent>
    </Dialog>
  );
}

export function OffersRules() {
  const canManage = useCan('offers.manage');
  const [editing, setEditing] = useState<OfferRule | null>(null);
  const q = useQuery({ queryKey: ['offers', 'rules'], queryFn: ({ signal }) => listRules(signal) });
  const columns: ColumnDef<OfferRule, unknown>[] = [
    { id: 'rule', header: 'Rule', meta: { primary: true }, cell: ({ row }) => <span className="font-bold">{humanize(row.original.rule_key)}</span> },
    { id: 'on', header: 'Status', cell: ({ row }) => <Pill tone={row.original.is_enabled ? 'lagoon' : 'mute'}>{row.original.is_enabled ? 'On' : 'Off'}</Pill> },
    { id: 'priority', header: 'Priority', meta: { className: 'text-right' }, cell: ({ row }) => formatNumber(row.original.priority) },
    { id: 'bonus', header: 'Bonus %', meta: { className: 'text-right' }, cell: ({ row }) => `${Number(row.original.bonus_percentage)}%` },
    { id: 'discount', header: 'Discount %', meta: { className: 'text-right' }, cell: ({ row }) => `${Number(row.original.discount_percentage)}%` },
    { id: 'validity', header: 'Valid for', meta: { className: 'text-right' }, cell: ({ row }) => `${formatNumber(row.original.validity_minutes)} min` },
    { id: 'cooldown', header: 'Cooldown', meta: { className: 'text-right' }, cell: ({ row }) => `${formatNumber(row.original.cooldown_hours)} h` },
    { id: 'updated', header: 'Updated', cell: ({ row }) => <RelativeTime value={row.original.updated_at} /> },
    {
      id: 'edit',
      header: () => <span className="sr-only">Edit</span>,
      meta: { label: '' },
      cell: ({ row }) => (
        <Button size="icon-sm" variant="subtle" aria-label={`${canManage ? 'Edit' : 'View'} ${humanize(row.original.rule_key)}`} onClick={(e) => { e.stopPropagation(); setEditing(row.original); }}>
          <Pencil />
        </Button>
      ),
    },
  ];
  return (
    <Card>
      <DataTable
        caption="Offer rules"
        columns={columns}
        data={q.data}
        isLoading={q.isLoading}
        error={q.error}
        onRetry={() => q.refetch()}
        getRowId={(r) => r.rule_key}
        onRowClick={setEditing}
        rowLabel={(r) => `Open ${humanize(r.rule_key)}`}
        empty={<EmptyState title="No rules" />}
      />
      {editing && <RuleDrawer key={editing.rule_key} rule={editing} onClose={() => setEditing(null)} />}
    </Card>
  );
}
