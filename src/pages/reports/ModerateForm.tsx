import { useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { moderateReport } from '@/api/reports';
import { isApiError } from '@/api/errors';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Field } from '@/components/common/Field';
import { applyServerErrors } from '@/lib/forms';
import { cn } from '@/lib/utils';
import { istLocalToIso, MODERATION_ACTIONS } from './reportMeta';

export const moderateSchema = z
  .object({
    action: z.enum(['dismiss', 'warning', 'temporary_suspension', 'permanent_deactivation', 'close']),
    reason: z.string().trim().min(1, 'Give a reason').max(5000, 'At most 5000 characters'),
    suspended_until: z.string().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.action === 'temporary_suspension') {
      if (!v.suspended_until) {
        ctx.addIssue({ code: 'custom', path: ['suspended_until'], message: 'Pick when the suspension ends' });
      } else if (Date.parse(istLocalToIso(v.suspended_until)) <= Date.now()) {
        ctx.addIssue({ code: 'custom', path: ['suspended_until'], message: 'Must be in the future' });
      }
    }
  });
export type ModerateValues = z.infer<typeof moderateSchema>;

export function toModerationBody(v: ModerateValues) {
  return {
    action: v.action,
    reason: v.reason.trim(),
    // Only temporary suspensions may carry an end time; the API rejects it otherwise.
    suspended_until: v.action === 'temporary_suspension' && v.suspended_until ? istLocalToIso(v.suspended_until) : null,
  };
}

export function ModerateForm({ reportId, onDone }: { reportId: string; onDone?: () => void }) {
  const qc = useQueryClient();
  const { register, handleSubmit, watch, setValue, setError, formState, reset } = useForm<ModerateValues>({
    resolver: zodResolver(moderateSchema),
    defaultValues: { action: 'warning', reason: '', suspended_until: '' },
  });
  const action = watch('action');
  const onSubmit = handleSubmit(async (v) => {
    try {
      const res = await moderateReport(reportId, toModerationBody(v));
      toast.success(res.message);
      reset();
      await qc.invalidateQueries({ queryKey: ['reports'] });
      onDone?.();
    } catch (e) {
      if (isApiError(e) && e.status === 409) {
        toast.error("This conflicts with the report's current state. Refreshed.");
        await qc.invalidateQueries({ queryKey: ['reports'] });
        return;
      }
      applyServerErrors(e, setError, ['action', 'reason', 'suspended_until']);
    }
  });
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {formState.errors.root?.server && (
        <p role="alert" className="rounded-control border border-rose/40 bg-rose/[.12] px-3 py-2 text-sm text-[#FFB3C1]">{formState.errors.root.server.message}</p>
      )}
      <fieldset>
        <legend className="mb-2 text-[13px] font-bold text-soft">Action</legend>
        <div className="grid gap-2">
          {MODERATION_ACTIONS.map((a) => (
            <label key={a.value} className={cn('flex cursor-pointer items-start gap-3 rounded-control border px-3.5 py-2.5', action === a.value ? 'border-rose bg-rose/[.08]' : 'border-line hover:border-soft/40')}>
              <input type="radio" value={a.value} checked={action === a.value} onChange={() => setValue('action', a.value)} className="mt-1 accent-[#FF4D6D]" name="action" />
              <span>
                <span className="block text-sm font-bold">{a.label}</span>
                <span className="block text-xs text-soft">{a.hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {action === 'temporary_suspension' && (
        <Field label="Suspended until (IST)" error={formState.errors.suspended_until?.message}>
          <Input type="datetime-local" {...register('suspended_until')} />
        </Field>
      )}
      <Field label="Reason" error={formState.errors.reason?.message} hint="Saved in the report's history.">
        <Textarea maxLength={5000} {...register('reason')} />
      </Field>
      <Button type="submit" variant={action === 'permanent_deactivation' ? 'danger' : 'primary'} loading={formState.isSubmitting}>
        Apply action
      </Button>
    </form>
  );
}
