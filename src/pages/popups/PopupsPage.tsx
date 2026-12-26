import { useState } from 'react';
import { Link } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Coins, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { notificationLinks } from '@/api/notifications';
import { createPopup, deletePopup, listPopups, updatePopup, type Popup, type PopupWrite } from '@/api/popups';
import { useCan } from '@/auth/AuthProvider';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { PageHeader } from '@/components/common/PageHeader';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { DataTable } from '@/components/common/DataTable';
import { Pagination } from '@/components/common/Pagination';
import { ExactTime } from '@/components/common/DateTime';
import { Pill, type Tone } from '@/components/common/Pill';
import { EmptyState } from '@/components/common/States';
import { formatNumber } from '@/lib/format';
import { toastError } from '@/lib/forms';
import { UUID_RE } from '@/lib/utils';
import { AUDIENCE_LABELS } from '@/pages/notifications/NotificationsPage';

type Audience = PopupWrite['audience'];
type Platform = NonNullable<PopupWrite['platform']>;
type Frequency = NonNullable<PopupWrite['frequency']>;
type Style = NonNullable<PopupWrite['style']>;

export const LIMITS = { kicker: 30, title: 60, message: 240, highlight: 40, button: 24 } as const;
const HOST_PROFILE = 'host';

const PLATFORM_LABELS: Record<Platform, string> = { all: 'Android and iPhone', android: 'Android only', ios: 'iPhone only' };
const FREQUENCY_LABELS: Record<Frequency, string> = {
  once: 'Once per user',
  daily: 'Once a day',
  every_open: 'Every time the app opens',
};
const STYLE_LABELS: Record<Style, string> = { offer: 'Offer (gold coin card)', alert: 'Alert (plain notice)' };
const statusTone: Record<string, Tone> = { live: 'lagoon', scheduled: 'marigold', ended: 'mute', off: 'mute' };

const IST_MS = 5.5 * 60 * 60 * 1000;
/** ISO instant → "YYYY-MM-DDTHH:mm" in IST for a datetime-local input. */
function toIstLocal(iso: string | null | undefined): string {
  return iso ? new Date(Date.parse(iso) + IST_MS).toISOString().slice(0, 16) : '';
}
function fromIstLocal(local: string): string | null {
  return local ? `${local}:00+05:30` : null;
}

type Form = {
  style: Style;
  kicker: string;
  title: string;
  message: string;
  highlight: string;
  image_url: string;
  button_label: string;
  linkChoice: string;
  hostId: string;
  show_countdown: boolean;
  audience: Audience;
  platform: Platform;
  user_id: string;
  frequency: Frequency;
  priority: string;
  starts_at: string;
  ends_at: string;
  is_active: boolean;
};

const EMPTY: Form = {
  style: 'offer',
  kicker: '',
  title: '',
  message: '',
  highlight: '',
  image_url: '',
  button_label: 'Buy now',
  linkChoice: '/coins',
  hostId: '',
  show_countdown: false,
  audience: 'everyone',
  platform: 'all',
  user_id: '',
  frequency: 'once',
  priority: '0',
  starts_at: '',
  ends_at: '',
  is_active: true,
};

function fromPopup(p: Popup): Form {
  const host = p.link.startsWith('/hosts/');
  return {
    style: p.style as Style,
    kicker: p.kicker ?? '',
    title: p.title,
    message: p.message ?? '',
    highlight: p.highlight ?? '',
    image_url: p.image_url ?? '',
    button_label: p.button_label,
    linkChoice: host ? HOST_PROFILE : p.link,
    hostId: host ? p.link.slice('/hosts/'.length) : '',
    show_countdown: p.show_countdown,
    audience: p.audience as Audience,
    platform: p.platform as Platform,
    user_id: p.target_user_id ?? '',
    frequency: p.frequency as Frequency,
    priority: String(p.priority),
    starts_at: toIstLocal(p.starts_at),
    ends_at: toIstLocal(p.ends_at),
    is_active: p.is_active,
  };
}

function toBody(f: Form): PopupWrite {
  return {
    style: f.style,
    kicker: f.kicker.trim() || null,
    title: f.title.trim(),
    message: f.message.trim() || null,
    highlight: f.highlight.trim() || null,
    image_url: f.image_url.trim() || null,
    button_label: f.button_label.trim(),
    link: f.linkChoice === HOST_PROFILE ? `/hosts/${f.hostId.trim()}` : f.linkChoice,
    show_countdown: f.show_countdown,
    audience: f.audience,
    platform: f.platform,
    user_id: f.audience === 'user' ? f.user_id.trim() : null,
    frequency: f.frequency,
    priority: Number(f.priority) || 0,
    starts_at: fromIstLocal(f.starts_at),
    ends_at: fromIstLocal(f.ends_at),
    is_active: f.is_active,
  };
}

/** Problems that stop saving, in the order an admin would fix them. */
function problems(f: Form): string[] {
  const out: string[] = [];
  if (!f.title.trim()) out.push('Add a title.');
  if (!f.button_label.trim()) out.push('Add the button text.');
  if (f.linkChoice === HOST_PROFILE && !UUID_RE.test(f.hostId.trim())) out.push('Enter the host ID.');
  if (f.audience === 'user' && !UUID_RE.test(f.user_id.trim())) out.push('Enter the user ID.');
  if (f.image_url.trim() && !f.image_url.trim().startsWith('https://')) out.push('The image link must start with https://.');
  if (f.show_countdown && !f.ends_at) out.push('A countdown needs an end time.');
  if (f.starts_at && f.ends_at && f.ends_at <= f.starts_at) out.push('The end must be after the start.');
  return out;
}

function timeLeft(endsAt: string): string {
  const ms = Date.parse(fromIstLocal(endsAt) ?? '') - Date.now();
  if (!Number.isFinite(ms) || ms <= 0) return '00:00:00';
  const s = Math.floor(ms / 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

/** Roughly how it looks in the app. */
export function PopupPreview({ form }: { form: Form }) {
  const offer = form.style === 'offer';
  return (
    <div aria-label="Preview" className="rounded-3xl bg-night/80 p-4">
      <div
        className={
          offer
            ? 'rounded-2xl border-2 border-[#F5C451] bg-gradient-to-b from-[#3B1F5C] to-[#1E0F33] p-4 text-center'
            : 'rounded-2xl border border-line/60 bg-[#2A1840] p-4 text-center'
        }
      >
        {form.image_url.trim().startsWith('https://') && (
          <img src={form.image_url.trim()} alt="" className="mb-3 max-h-32 w-full rounded-xl object-cover" />
        )}
        {form.kicker && <p className="text-xs font-bold uppercase tracking-wider text-[#F5C451]">{form.kicker}</p>}
        <p className="text-lg font-extrabold">{form.title || 'Title'}</p>
        {form.highlight && (
          <p className="my-2 inline-flex items-center gap-1.5 text-2xl font-extrabold text-[#F5C451]">
            {offer && <Coins className="size-5" aria-hidden />}
            {form.highlight}
          </p>
        )}
        {form.message && <p className="text-sm text-soft">{form.message}</p>}
        {form.show_countdown && form.ends_at && (
          <p className="mt-2 text-sm">
            Ends in <span className="font-mono font-bold text-[#F5C451] tabular">{timeLeft(form.ends_at)}</span>
          </p>
        )}
        <span className="mt-3 inline-block rounded-full bg-primary px-5 py-2 text-sm font-extrabold text-white">
          {form.button_label || 'Button'}
        </span>
      </div>
    </div>
  );
}

function Counter({ value, max }: { value: string; max: number }) {
  return (
    <span className="text-xs text-mute tabular">
      {value.length}/{max}
    </span>
  );
}

function Editor({ editing, onDone }: { editing: Popup | null; onDone: () => void }) {
  const qc = useQueryClient();
  const [form, setForm] = useState<Form>(editing ? fromPopup(editing) : EMPTY);
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value }));
  const links = useQuery({ queryKey: ['notifications', 'links'], queryFn: ({ signal }) => notificationLinks(signal), staleTime: Infinity });
  const issues = problems(form);

  const save = useMutation({
    mutationFn: () => (editing ? updatePopup(editing.id, toBody(form)) : createPopup(toBody(form))),
    onSuccess: () => {
      toast.success(editing ? 'Popup updated' : 'Popup created');
      void qc.invalidateQueries({ queryKey: ['popups'] });
      onDone();
    },
    onError: (error) => toastError(error, 'Not saved'),
  });

  const text = (key: 'kicker' | 'title' | 'highlight' | 'button_label', label: string, max: number, placeholder: string) => (
    <div className="space-y-1.5">
      <div className="flex justify-between">
        <Label htmlFor={`p-${key}`}>{label}</Label>
        <Counter value={form[key]} max={max} />
      </div>
      <Input id={`p-${key}`} value={form[key]} maxLength={max} placeholder={placeholder} onChange={(e) => set(key, e.target.value)} />
    </div>
  );

  return (
    <Card id="popup-editor">
      <CardHeader>
        <CardTitle>{editing ? `Edit “${editing.title}”` : 'New popup'}</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          className="grid gap-6 lg:grid-cols-[1fr_320px]"
          onSubmit={(e) => {
            e.preventDefault();
            if (issues.length === 0) save.mutate();
          }}
        >
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="p-style">Look</Label>
                <Select value={form.style} onValueChange={(v) => set('style', v as Style)}>
                  <SelectTrigger id="p-style" aria-label="Look">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(STYLE_LABELS) as Style[]).map((s) => (
                      <SelectItem key={s} value={s}>
                        {STYLE_LABELS[s]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {text('kicker', 'Small line above the title', LIMITS.kicker, 'Limited offer')}
            </div>
            {text('title', 'Title', LIMITS.title, 'Weekend coin deal')}
            {text('highlight', 'Big line (optional)', LIMITS.highlight, '1,200 coins')}
            <div className="space-y-1.5">
              <div className="flex justify-between">
                <Label htmlFor="p-message">Message (optional)</Label>
                <Counter value={form.message} max={LIMITS.message} />
              </div>
              <Textarea
                id="p-message"
                value={form.message}
                maxLength={LIMITS.message}
                placeholder="Extra coins on every pack until Sunday night."
                onChange={(e) => set('message', e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="p-image">Image link (optional, https)</Label>
              <Input id="p-image" value={form.image_url} placeholder="https://…" onChange={(e) => set('image_url', e.target.value)} />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {text('button_label', 'Button text', LIMITS.button, 'Buy now')}
              <div className="space-y-1.5">
                <Label htmlFor="p-link">Button opens</Label>
                <Select value={form.linkChoice} onValueChange={(v) => set('linkChoice', v)}>
                  <SelectTrigger id="p-link" aria-label="Button opens">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(links.data?.data ?? []).map((l) => (
                      <SelectItem key={l.path} value={l.path}>
                        {l.label}
                      </SelectItem>
                    ))}
                    <SelectItem value={HOST_PROFILE}>A host's profile</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            {form.linkChoice === HOST_PROFILE && (
              <div className="space-y-1.5">
                <Label htmlFor="p-host">Host ID</Label>
                <Input id="p-host" value={form.hostId} className="font-mono" onChange={(e) => set('hostId', e.target.value)} />
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="p-audience">Show to</Label>
                <Select value={form.audience} onValueChange={(v) => set('audience', v as Audience)}>
                  <SelectTrigger id="p-audience" aria-label="Show to">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(AUDIENCE_LABELS) as Audience[]).map((a) => (
                      <SelectItem key={a} value={a}>
                        {AUDIENCE_LABELS[a]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="p-platform">Phones</Label>
                <Select value={form.platform} onValueChange={(v) => set('platform', v as Platform)}>
                  <SelectTrigger id="p-platform" aria-label="Phones">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(PLATFORM_LABELS) as Platform[]).map((p) => (
                      <SelectItem key={p} value={p}>
                        {PLATFORM_LABELS[p]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="p-frequency">How often</Label>
                <Select value={form.frequency} onValueChange={(v) => set('frequency', v as Frequency)}>
                  <SelectTrigger id="p-frequency" aria-label="How often">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(FREQUENCY_LABELS) as Frequency[]).map((f) => (
                      <SelectItem key={f} value={f}>
                        {FREQUENCY_LABELS[f]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            {form.audience === 'user' && (
              <div className="space-y-1.5">
                <Label htmlFor="p-user">User ID</Label>
                <Input id="p-user" value={form.user_id} className="font-mono" onChange={(e) => set('user_id', e.target.value)} />
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="p-start">Starts (IST, empty = now)</Label>
                <Input id="p-start" type="datetime-local" value={form.starts_at} onChange={(e) => set('starts_at', e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="p-end">Ends (IST, optional)</Label>
                <Input id="p-end" type="datetime-local" value={form.ends_at} onChange={(e) => set('ends_at', e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="p-priority">Priority</Label>
                <Input
                  id="p-priority"
                  type="number"
                  min={-100}
                  max={100}
                  value={form.priority}
                  onChange={(e) => set('priority', e.target.value)}
                />
              </div>
            </div>
            <div className="flex flex-wrap gap-6">
              <label className="flex items-center gap-2 text-sm">
                <Switch checked={form.show_countdown} onCheckedChange={(v) => set('show_countdown', v)} aria-label="Show countdown" />
                Show a countdown to the end
              </label>
              <label className="flex items-center gap-2 text-sm">
                <Switch checked={form.is_active} onCheckedChange={(v) => set('is_active', v)} aria-label="Turned on" />
                Turned on
              </label>
            </div>
          </div>

          <div className="space-y-4">
            <PopupPreview form={form} />
            {issues.length > 0 && (
              <ul className="space-y-1 text-sm text-soft" aria-live="polite">
                {issues.map((i) => (
                  <li key={i}>{i}</li>
                ))}
              </ul>
            )}
            <div className="flex gap-2">
              <Button type="submit" variant="primary" className="flex-1" disabled={issues.length > 0} loading={save.isPending}>
                {editing ? 'Save changes' : 'Create popup'}
              </Button>
              {editing && (
                <Button type="button" variant="ghost" onClick={onDone}>
                  Cancel
                </Button>
              )}
            </div>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function whoText(p: Popup): string {
  const who = AUDIENCE_LABELS[p.audience as Audience] ?? p.audience;
  return p.platform === 'all' ? who : `${who} · ${PLATFORM_LABELS[p.platform as Platform] ?? p.platform}`;
}

function List({ onEdit }: { onEdit: (p: Popup) => void }) {
  const qc = useQueryClient();
  const canWrite = useCan('popups.write');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [deleting, setDeleting] = useState<Popup | null>(null);
  const q = useQuery({
    queryKey: ['popups', 'list', page, limit],
    queryFn: ({ signal }) => listPopups({ page, limit }, signal),
    placeholderData: keepPreviousData,
  });
  const toggle = useMutation({
    mutationFn: (p: Popup) => updatePopup(p.id, { ...toBody(fromPopup(p)), is_active: !p.is_active }),
    onSuccess: (r) => {
      toast.success(r.data.is_active ? 'Popup turned on' : 'Popup turned off');
      void qc.invalidateQueries({ queryKey: ['popups'] });
    },
    onError: (error) => toastError(error, 'Not changed'),
  });

  const columns: ColumnDef<Popup, unknown>[] = [
    {
      id: 'popup',
      header: 'Popup',
      meta: { primary: true },
      cell: ({ row }) => (
        <div className="min-w-0 max-w-md">
          <p className="font-bold">{row.original.title}</p>
          {row.original.highlight && <p className="text-sm text-[#F5C451]">{row.original.highlight}</p>}
          <p className="mt-0.5 font-mono text-xs text-mute">
            “{row.original.button_label}” opens {row.original.link}
          </p>
        </div>
      ),
    },
    {
      id: 'who',
      header: 'Shown to',
      cell: ({ row }) =>
        row.original.audience === 'user' && row.original.target_user_id ? (
          <Link to={`/users/${row.original.target_user_id}`} className="text-lagoon hover:underline">
            {whoText(row.original)}
          </Link>
        ) : (
          whoText(row.original)
        ),
    },
    { id: 'often', header: 'How often', cell: ({ row }) => FREQUENCY_LABELS[row.original.frequency as Frequency] ?? row.original.frequency },
    { id: 'status', header: 'Status', cell: ({ row }) => <Pill tone={statusTone[row.original.status] ?? 'mute'}>{row.original.status}</Pill> },
    {
      id: 'when',
      header: 'Runs',
      cell: ({ row }) => (
        <span className="text-sm">
          <ExactTime value={row.original.starts_at} />
          <span className="block text-mute">
            {row.original.ends_at ? (
              <>
                until <ExactTime value={row.original.ends_at} />
              </>
            ) : (
              'until turned off'
            )}
          </span>
        </span>
      ),
    },
    {
      id: 'stats',
      header: 'Seen / tapped',
      meta: { className: 'text-right' },
      cell: ({ row }) => (
        <span className="whitespace-nowrap tabular">
          <span className="font-bold">{formatNumber(row.original.seen_users)}</span>
          <span className="text-soft"> / {formatNumber(row.original.tapped_users)}</span>
        </span>
      ),
    },
    ...(canWrite
      ? [
          {
            id: 'actions',
            header: 'Actions',
            cell: ({ row }) => (
              <div className="flex items-center gap-1">
                <Switch
                  checked={row.original.is_active}
                  onCheckedChange={() => toggle.mutate(row.original)}
                  aria-label={`${row.original.is_active ? 'Turn off' : 'Turn on'} ${row.original.title}`}
                />
                <Button size="icon-sm" variant="subtle" aria-label={`Edit ${row.original.title}`} onClick={() => onEdit(row.original)}>
                  <Pencil />
                </Button>
                <Button size="icon-sm" variant="subtle" aria-label={`Delete ${row.original.title}`} onClick={() => setDeleting(row.original)}>
                  <Trash2 />
                </Button>
              </div>
            ),
          } satisfies ColumnDef<Popup, unknown>,
        ]
      : []),
  ];

  const d = q.data?.data;
  return (
    <>
      <DataTable
        caption="App popups"
        columns={columns}
        data={d?.items}
        isLoading={q.isLoading}
        error={q.error}
        onRetry={() => q.refetch()}
        getRowId={(p) => p.id}
        empty={<EmptyState title="No popups yet" hint="Popups you create show here with how many users saw and tapped them." />}
      />
      {d && d.items.length > 0 && (
        <Pagination
          page={d.page}
          pages={d.total_pages}
          total={d.total}
          limit={limit}
          onPage={setPage}
          onLimit={(l) => {
            setLimit(l);
            setPage(1);
          }}
        />
      )}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Delete this popup?"
        description={`“${deleting?.title ?? ''}” and its seen and tapped counts are deleted. To just hide it, turn it off instead.`}
        confirmLabel="Delete popup"
        danger
        onConfirm={async () => {
          if (!deleting) return;
          try {
            await deletePopup(deleting.id);
            toast.success('Popup deleted');
            void qc.invalidateQueries({ queryKey: ['popups'] });
          } catch (error) {
            toastError(error, 'Not deleted');
            throw error;
          }
        }}
      />
    </>
  );
}

export function PopupsPage() {
  const canWrite = useCan('popups.write');
  const [editing, setEditing] = useState<Popup | null>(null);
  const [creating, setCreating] = useState(false);
  const editorOpen = creating || editing !== null;
  return (
    <>
      <PageHeader
        title="App popups"
        description="Offers and alerts the app shows when it opens. The button takes users to the screen you choose."
        actions={
          canWrite && !editorOpen ? (
            <Button variant="primary" onClick={() => setCreating(true)}>
              <Plus /> New popup
            </Button>
          ) : undefined
        }
      />
      <div className="space-y-6">
        {canWrite && editorOpen && (
          <Editor
            key={editing?.id ?? 'new'}
            editing={editing}
            onDone={() => {
              setEditing(null);
              setCreating(false);
            }}
          />
        )}
        <List
          onEdit={(p) => {
            setCreating(false);
            setEditing(p);
            requestAnimationFrame(() => document.getElementById('popup-editor')?.scrollIntoView?.({ behavior: 'smooth' }));
          }}
        />
      </div>
    </>
  );
}
