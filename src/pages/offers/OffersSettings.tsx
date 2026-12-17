import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { getSettings, updateSettings, type OfferSettings, type OfferSettingsUpdate } from '@/api/offers';
import { useCan } from '@/auth/AuthProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Skeleton } from '@/components/ui/skeleton';
import { Field } from '@/components/common/Field';
import { ExactTime } from '@/components/common/DateTime';
import { ErrorState } from '@/components/common/States';
import { applyServerErrors } from '@/lib/forms';

// Limits mirror OfferSettingsUpdate in app/schemas/offer.py.
const n = (min: number, max: number, int = true) =>
  z.coerce
    .number({ invalid_type_error: 'Enter a number' })
    .min(min, `At least ${min}`)
    .max(max, `At most ${max}`)
    .refine((v) => !int || Number.isInteger(v), 'Whole numbers only');

const schema = z.object({
  is_enabled: z.boolean(),
  max_offers_per_user_per_day: n(0, 50),
  max_active_offers_per_user: n(1, 10),
  max_conversions_per_user_per_30_days: n(0, 1000),
  max_bonus_coins: n(1, 1_000_000),
  max_discount_percentage: n(0, 90, false),
  min_final_price: n(0.01, 100_000, false),
  min_calls_for_eligibility: n(0, 1000),
  generation_interval_minutes: n(5, 10080),
});
type Values = z.infer<typeof schema>;
const FIELDS = Object.keys(schema.shape) as (keyof Values)[];

function toValues(s: OfferSettings): Values {
  return {
    is_enabled: s.is_enabled,
    max_offers_per_user_per_day: s.max_offers_per_user_per_day,
    max_active_offers_per_user: s.max_active_offers_per_user,
    max_conversions_per_user_per_30_days: s.max_conversions_per_user_per_30_days,
    max_bonus_coins: s.max_bonus_coins,
    max_discount_percentage: Number(s.max_discount_percentage),
    min_final_price: Number(s.min_final_price),
    min_calls_for_eligibility: s.min_calls_for_eligibility,
    generation_interval_minutes: s.generation_interval_minutes,
  };
}

const LABELS: Record<Exclude<keyof Values, 'is_enabled'>, { label: string; hint: string }> = {
  max_offers_per_user_per_day: { label: 'Max offers per user per day', hint: '0–50' },
  max_active_offers_per_user: { label: 'Max active offers per user', hint: '1–10' },
  max_conversions_per_user_per_30_days: { label: 'Max conversions per user per 30 days', hint: 'Whole number' },
  max_bonus_coins: { label: 'Max bonus coins per offer', hint: '1–1,000,000 coins' },
  max_discount_percentage: { label: 'Max discount %', hint: '0–90' },
  min_final_price: { label: 'Min final price (₹)', hint: 'Above ₹0, up to ₹1,00,000' },
  min_calls_for_eligibility: { label: 'Min calls before a user gets offers', hint: '0–1000' },
  generation_interval_minutes: { label: 'Generation interval (minutes)', hint: '5 minutes to 7 days' },
};

export function OffersSettings() {
  const qc = useQueryClient();
  const canManage = useCan('offers.manage');
  const q = useQuery({ queryKey: ['offers', 'settings'], queryFn: ({ signal }) => getSettings(signal) });
  const form = useForm<Values>({ resolver: zodResolver(schema), values: q.data ? toValues(q.data) : undefined });
  const { register, handleSubmit, setError, watch, setValue, formState, reset } = form;

  if (q.isLoading) return <Skeleton className="h-96 rounded-card" />;
  if (q.error || !q.data) return <Card><ErrorState error={q.error} onRetry={() => q.refetch()} /></Card>;
  const initial = toValues(q.data);

  const onSubmit = handleSubmit(async (v) => {
    const body: OfferSettingsUpdate = {};
    for (const k of FIELDS) if (v[k] !== initial[k]) (body as Record<string, unknown>)[k] = v[k];
    if (Object.keys(body).length === 0) return;
    try {
      const saved = await updateSettings(body);
      qc.setQueryData(['offers', 'settings'], saved);
      reset(toValues(saved));
      toast.success('Offer settings saved. They apply to offers generated from now on.');
    } catch (e) {
      applyServerErrors(e, setError, FIELDS);
    }
  });

  return (
    <Card>
      <CardContent>
        <form onSubmit={onSubmit} noValidate className="space-y-5">
          {formState.errors.root?.server && (
            <p role="alert" className="rounded-control border border-rose/40 bg-rose/[.12] px-3 py-2 text-sm text-[#FFB3C1]">
              {formState.errors.root.server.message}
            </p>
          )}
          <div className="flex items-center justify-between gap-4 rounded-control border border-line px-4 py-3">
            <div>
              <label htmlFor="offers-enabled" className="font-bold">Offer engine on</label>
              <p className="text-xs text-soft">Off stops new offers from being generated.</p>
            </div>
            <Switch id="offers-enabled" checked={watch('is_enabled')} onCheckedChange={(v) => setValue('is_enabled', v, { shouldDirty: true })} disabled={!canManage} />
          </div>
          <fieldset disabled={!canManage} className="grid gap-4 sm:grid-cols-2">
            <legend className="sr-only">Limits</legend>
            {(Object.keys(LABELS) as (keyof typeof LABELS)[]).map((k) => (
              <Field key={k} label={LABELS[k].label} hint={LABELS[k].hint} error={formState.errors[k]?.message}>
                <Input type="number" inputMode="decimal" step="any" className="tabular" {...register(k)} />
              </Field>
            ))}
          </fieldset>
          <p className="text-xs text-soft">
            Last run started <ExactTime value={q.data.last_generation_started_at} />, finished <ExactTime value={q.data.last_generation_completed_at} />.
          </p>
          {canManage && (
            <div className="flex gap-2">
              <Button type="submit" variant="primary" loading={formState.isSubmitting} disabled={!formState.isDirty}>
                Save settings
              </Button>
              <Button type="button" onClick={() => reset(initial)} disabled={!formState.isDirty || formState.isSubmitting}>
                Undo changes
              </Button>
            </div>
          )}
        </form>
      </CardContent>
    </Card>
  );
}
