import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUpCircle, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import { listAppUpdatePolicies, saveAppUpdatePolicy, type AppPlatform, type AppUpdatePolicy, type AppUpdatePolicyWrite } from '@/api/appUpdates';
import { useCan } from '@/auth/AuthProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Textarea } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Field } from '@/components/common/Field';
import { PageHeader } from '@/components/common/PageHeader';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { ExactTime } from '@/components/common/DateTime';
import { ErrorState } from '@/components/common/States';
import { toastError } from '@/lib/forms';

export const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=io.bignext.emotalker';

const STORE: Record<AppPlatform, { name: string; prefix: string; example: string }> = {
  android: { name: 'Google Play', prefix: 'https://play.google.com/store/apps/details?id=', example: PLAY_STORE_URL },
  ios: { name: 'App Store', prefix: 'https://apps.apple.com/', example: 'https://apps.apple.com/in/app/emotalker/id…' },
};

// Mirrors app/schemas/app_version.py.
export const LIMITS = { version: 20, build: 10_000_000, storeUrl: 300, title: 80, notes: 1000 } as const;
const VERSION_RE = /^\d{1,4}(\.\d{1,4}){0,3}$/;

/** The words the app shows; keep in step with lib/features/app_update in the app. */
export const DIALOG_TEXT = {
  optional: {
    title: 'A New EmoTalker Update Is Available!',
    body: "We've improved your EmoTalker experience. Update now to enjoy the latest features and improvements.",
  },
  required: {
    title: 'Update Required',
    body: 'Your version of EmoTalker is no longer supported. Please update to continue using the app.',
  },
} as const;

type Form = {
  latest_version: string;
  latest_build: string;
  min_supported_version: string;
  min_supported_build: string;
  force_update: boolean;
  update_enabled: boolean;
  store_url: string;
  release_title: string;
  release_notes: string;
};

function fromPolicy(p: AppUpdatePolicy): Form {
  return {
    latest_version: p.latest_version,
    latest_build: String(p.latest_build),
    min_supported_version: p.min_supported_version,
    min_supported_build: String(p.min_supported_build),
    force_update: p.force_update ?? false,
    update_enabled: p.update_enabled ?? false,
    store_url: p.store_url ?? '',
    release_title: p.release_title ?? '',
    release_notes: p.release_notes ?? '',
  };
}

function toBody(f: Form): AppUpdatePolicyWrite {
  const text = (v: string) => v.trim() || null;
  return {
    latest_version: f.latest_version.trim(),
    latest_build: Number(f.latest_build),
    min_supported_version: f.min_supported_version.trim(),
    min_supported_build: Number(f.min_supported_build),
    force_update: f.force_update,
    update_enabled: f.update_enabled,
    store_url: text(f.store_url),
    release_title: text(f.release_title),
    release_notes: text(f.release_notes),
  };
}

/** "1.2" < "1.10"; then by build. Negative when a is older than b. */
export function compareVersions(a: string, aBuild: number, b: string, bBuild: number): number {
  const parts = (v: string) => {
    const p = v.split('.').map(Number);
    while (p.length < 4) p.push(0);
    return p;
  };
  const pa = parts(a);
  const pb = parts(b);
  for (let i = 0; i < 4; i++) if (pa[i] !== pb[i]) return pa[i]! - pb[i]!;
  return aBuild - bBuild;
}

const isBuild = (v: string) => /^\d+$/.test(v.trim()) && Number(v) <= LIMITS.build;

export function problems(platform: AppPlatform, f: Form): Partial<Record<keyof Form, string>> {
  const out: Partial<Record<keyof Form, string>> = {};
  for (const key of ['latest_version', 'min_supported_version'] as const) {
    if (!VERSION_RE.test(f[key].trim())) out[key] = 'Use a version like 1.0.3';
  }
  for (const key of ['latest_build', 'min_supported_build'] as const) {
    if (!isBuild(f[key])) out[key] = 'A whole number, 0 or more';
  }
  if (!out.latest_version && !out.min_supported_version && !out.latest_build && !out.min_supported_build) {
    if (compareVersions(f.min_supported_version.trim(), Number(f.min_supported_build), f.latest_version.trim(), Number(f.latest_build)) > 0) {
      out.min_supported_version = "Can't be newer than the latest version";
    }
  }
  const url = f.store_url.trim();
  const store = STORE[platform];
  if (!url && f.update_enabled) out.store_url = `Add the ${store.name} link before turning updates on`;
  else if (url && !url.startsWith(store.prefix)) out.store_url = `Must start with ${store.prefix}`;
  if (url.length > LIMITS.storeUrl) out.store_url = `At most ${LIMITS.storeUrl} characters`;
  if (f.release_title.trim().length > LIMITS.title) out.release_title = `At most ${LIMITS.title} characters`;
  if (f.release_notes.trim().length > LIMITS.notes) out.release_notes = `At most ${LIMITS.notes} characters`;
  return out;
}

/** Whether saving makes some installed versions unusable that weren't before. */
export function blocksMore(before: Form, after: Form): boolean {
  if (!after.update_enabled) return false;
  if (after.force_update && (!before.force_update || !before.update_enabled)) return true;
  // Turning updates on: the first release (1.0.0, build 0) as minimum blocks no one.
  if (!before.update_enabled) return compareVersions(after.min_supported_version, Number(after.min_supported_build), '1.0.0', 0) > 0;
  return compareVersions(after.min_supported_version, Number(after.min_supported_build), before.min_supported_version, Number(before.min_supported_build)) > 0 ||
    (after.force_update && compareVersions(after.latest_version, Number(after.latest_build), before.latest_version, Number(before.latest_build)) > 0);
}

export function UpdatePreview({ required, form }: { required: boolean; form: Pick<Form, 'release_title' | 'release_notes'> }) {
  const text = required ? DIALOG_TEXT.required : DIALOG_TEXT.optional;
  return (
    <div aria-label={required ? 'Required update preview' : 'Optional update preview'} className="rounded-3xl bg-night/80 p-4">
      <div className="rounded-2xl border border-[#B79CFF]/60 bg-gradient-to-b from-[#3B1F5C] to-[#1E0F33] p-5 text-center">
        <ArrowUpCircle className="mx-auto mb-2 size-10 text-[#F5C451]" aria-hidden />
        <p className="text-lg font-extrabold">{text.title}</p>
        <p className="mt-1 text-sm text-soft">{text.body}</p>
        {(form.release_title.trim() || form.release_notes.trim()) && (
          <div className="mt-3 rounded-xl bg-white/5 p-3 text-left">
            {form.release_title.trim() && <p className="text-sm font-bold">{form.release_title.trim()}</p>}
            {form.release_notes.trim() && <p className="whitespace-pre-line text-xs text-soft">{form.release_notes.trim()}</p>}
          </div>
        )}
        <span className="mt-4 block rounded-full bg-primary px-5 py-2 text-sm font-extrabold text-white">Update Now</span>
        {!required && <span className="mt-2 block text-sm font-bold text-soft">Later</span>}
      </div>
    </div>
  );
}

function PolicyForm({ policy }: { policy: AppUpdatePolicy }) {
  const qc = useQueryClient();
  const canWrite = useCan('app_updates.write');
  const platform = policy.platform;
  const initial = fromPolicy(policy);
  const [form, setForm] = useState<Form>(initial);
  const [confirming, setConfirming] = useState(false);
  const [preview, setPreview] = useState<'optional' | 'required'>('optional');
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value }));
  const issues = problems(platform, form);
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);
  const store = STORE[platform];
  const label = platform === 'android' ? 'Android' : 'iOS';

  const save = useMutation({
    mutationFn: () => saveAppUpdatePolicy(platform, toBody(form)),
    onSuccess: ({ data }) => {
      toast.success(`${label} update settings saved. Phones pick them up the next time the app opens.`);
      qc.setQueryData<AppUpdatePolicy[]>(['app-updates'], (old) => old?.map((p) => (p.platform === platform ? data : p)));
      setForm(fromPolicy(data));
    },
    onError: (error) => toastError(error, 'Not saved'),
  });

  const submit = () => {
    if (Object.keys(issues).length > 0 || save.isPending) return;
    if (blocksMore(initial, form)) setConfirming(true);
    else save.mutate();
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <form
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <fieldset disabled={!canWrite || save.isPending} className="space-y-4">
          <legend className="sr-only">{label} update settings</legend>
          <Card>
            <CardContent className="space-y-3">
              <Toggle
                id={`${platform}-enabled`}
                label="Update enabled"
                hint="Off: the app never asks to update and the API blocks no one, whatever the numbers below."
                checked={form.update_enabled}
                onChange={(v) => set('update_enabled', v)}
              />
              <Toggle
                id={`${platform}-force`}
                label="Force update"
                hint="Everyone below the latest version must update, not only those below the minimum."
                checked={form.force_update}
                onChange={(v) => set('force_update', v)}
              />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Versions</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <Field label="Latest version" hint="Newest in the store, e.g. 1.0.1" error={issues.latest_version}>
                <Input value={form.latest_version} maxLength={LIMITS.version} onChange={(e) => set('latest_version', e.target.value)} />
              </Field>
              <Field label="Latest build number" hint="e.g. 98" error={issues.latest_build}>
                <Input inputMode="numeric" className="tabular" value={form.latest_build} onChange={(e) => set('latest_build', e.target.value)} />
              </Field>
              <Field label="Minimum supported version" hint="Older must update to keep using the app" error={issues.min_supported_version}>
                <Input value={form.min_supported_version} maxLength={LIMITS.version} onChange={(e) => set('min_supported_version', e.target.value)} />
              </Field>
              <Field label="Minimum supported build number" hint="Within the minimum version" error={issues.min_supported_build}>
                <Input inputMode="numeric" className="tabular" value={form.min_supported_build} onChange={(e) => set('min_supported_build', e.target.value)} />
              </Field>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Store and release notes</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <Field label={`${store.name} URL`} hint={`The Update Now button opens it, e.g. ${store.example}`} error={issues.store_url}>
                <Input type="url" value={form.store_url} maxLength={LIMITS.storeUrl} onChange={(e) => set('store_url', e.target.value)} />
              </Field>
              <Field label="Release title" hint="Optional, e.g. Smoother calls" error={issues.release_title}>
                <Input value={form.release_title} maxLength={LIMITS.title} onChange={(e) => set('release_title', e.target.value)} />
              </Field>
              <Field label="Release notes" hint={`Optional, what's new; up to ${LIMITS.notes} characters`} error={issues.release_notes}>
                <Textarea value={form.release_notes} maxLength={LIMITS.notes} onChange={(e) => set('release_notes', e.target.value)} />
              </Field>
            </CardContent>
          </Card>
        </fieldset>
        <p className="text-xs text-soft">
          Last updated <ExactTime value={policy.updated_at} />
          {policy.updated_by_admin_name ? ` by ${policy.updated_by_admin_name}` : ''}. Every change is recorded in the audit log.
        </p>
        {canWrite && (
          <div className="flex gap-2">
            <Button type="submit" variant="primary" loading={save.isPending} disabled={!dirty || Object.keys(issues).length > 0}>
              Save configuration
            </Button>
            <Button type="button" onClick={() => setForm(initial)} disabled={!dirty || save.isPending}>
              Undo changes
            </Button>
          </div>
        )}
      </form>

      <div className="space-y-3">
        <div className="flex gap-2" role="group" aria-label="Preview">
          <Button type="button" size="sm" variant={preview === 'optional' ? 'primary' : undefined} onClick={() => setPreview('optional')}>
            Optional
          </Button>
          <Button type="button" size="sm" variant={preview === 'required' ? 'primary' : undefined} onClick={() => setPreview('required')}>
            Required
          </Button>
        </div>
        <UpdatePreview required={preview === 'required'} form={form} />
        <p className="text-xs text-soft">
          {platform === 'android'
            ? 'Android updates through Google Play inside the app: optional updates download in the background, required ones take over the screen.'
            : 'iOS opens the App Store listing. Apple installs the update; the app checks again when the user comes back.'}
        </p>
      </div>

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Make this ${label} update mandatory?`}
        danger
        confirmLabel="Yes, require it"
        description={
          <>
            {label} users on versions older than{' '}
            <strong>
              {form.force_update ? `${form.latest_version} (${form.latest_build})` : `${form.min_supported_version} (${form.min_supported_build})`}
            </strong>{' '}
            will see the Update Required screen and can&apos;t use the app until they update. Calls already in progress can finish. Make sure this
            version is live in the {store.name} first.
          </>
        }
        onConfirm={async () => {
          await save.mutateAsync();
          setConfirming(false);
        }}
      />
    </div>
  );
}

function Toggle({ id, label, hint, checked, onChange }: { id: string; label: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-control border border-line px-4 py-3">
      <div>
        <label htmlFor={id} className="font-bold">
          {label}
        </label>
        <p className="text-xs text-soft">{hint}</p>
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

export function AppUpdatesPage() {
  const q = useQuery({ queryKey: ['app-updates'], queryFn: async ({ signal }) => (await listAppUpdatePolicies(signal)).data });
  const [tab, setTab] = useState<AppPlatform>('android');

  return (
    <>
      <PageHeader
        title="App Update Management"
        description="Settings for when the app asks users to update. Android and iOS are set separately; changes apply without a new app build."
      />
      {q.isLoading && <Skeleton className="h-96 rounded-card" />}
      {(q.error || (!q.isLoading && !q.data)) && (
        <Card>
          <ErrorState error={q.error} onRetry={() => q.refetch()} />
        </Card>
      )}
      {q.data && (
        <Tabs value={tab} onValueChange={(v) => setTab(v as AppPlatform)}>
          <TabsList>
            <TabsTrigger value="android">
              <Smartphone className="mr-1.5 size-4" aria-hidden />
              Android
            </TabsTrigger>
            <TabsTrigger value="ios">
              <Smartphone className="mr-1.5 size-4" aria-hidden />
              iOS
            </TabsTrigger>
          </TabsList>
          {q.data.map((policy) => (
            <TabsContent key={policy.platform} value={policy.platform} className="mt-4">
              <PolicyForm key={policy.updated_at} policy={policy} />
            </TabsContent>
          ))}
        </Tabs>
      )}
    </>
  );
}
