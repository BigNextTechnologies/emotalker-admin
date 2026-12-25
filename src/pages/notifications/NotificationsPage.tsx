import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Bell, Send } from 'lucide-react';
import { toast } from 'sonner';
import {
  countAudience,
  listNotifications,
  notificationLinks,
  sendNotification,
  type Notification,
  type NotificationCreate,
} from '@/api/notifications';
import { useCan } from '@/auth/AuthProvider';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { PageHeader } from '@/components/common/PageHeader';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { DataTable } from '@/components/common/DataTable';
import { Pagination } from '@/components/common/Pagination';
import { ExactTime } from '@/components/common/DateTime';
import { Pill, type Tone } from '@/components/common/Pill';
import { EmptyState } from '@/components/common/States';
import { useDebounce } from '@/lib/useDebounce';
import { formatNumber } from '@/lib/format';
import { toastError } from '@/lib/forms';
import { UUID_RE } from '@/lib/utils';

type Audience = NotificationCreate['audience'];
type Platform = NonNullable<NotificationCreate['platform']>;

export const TITLE_MAX = 65;
export const BODY_MAX = 240;
const NO_LINK = 'none';
const HOST_PROFILE = 'host';

export const AUDIENCE_LABELS: Record<Audience, string> = {
  everyone: 'Everyone',
  hosts: 'Hosts',
  callers: 'Callers (not hosts)',
  user: 'One user',
};
const PLATFORM_LABELS: Record<Platform, string> = { all: 'Android and iPhone', android: 'Android only', ios: 'iPhone only' };
const statusTone: Record<string, Tone> = { sending: 'marigold', sent: 'lagoon', failed: 'rose' };

function audienceText(n: Notification): string {
  const who = n.audience === 'user' ? 'One user' : AUDIENCE_LABELS[n.audience as Audience] ?? n.audience;
  return n.platform === 'all' ? who : `${who} · ${PLATFORM_LABELS[n.platform as Platform] ?? n.platform}`;
}

const columns: ColumnDef<Notification, unknown>[] = [
  {
    id: 'message',
    header: 'Notification',
    meta: { primary: true },
    cell: ({ row }) => (
      <div className="min-w-0 max-w-md">
        <p className="font-bold">{row.original.title}</p>
        <p className="text-sm text-soft">{row.original.body}</p>
        {row.original.link && <p className="mt-0.5 font-mono text-xs text-mute">Opens {row.original.link}</p>}
      </div>
    ),
  },
  {
    id: 'audience',
    header: 'Sent to',
    cell: ({ row }) =>
      row.original.audience === 'user' && row.original.target_user_id ? (
        <Link to={`/users/${row.original.target_user_id}`} className="text-lagoon hover:underline">
          {audienceText(row.original)}
        </Link>
      ) : (
        audienceText(row.original)
      ),
  },
  {
    id: 'status',
    header: 'Status',
    cell: ({ row }) => (
      <span title={row.original.error ?? undefined}>
        <Pill tone={statusTone[row.original.status] ?? 'mute'}>{row.original.status}</Pill>
        {row.original.error && <p className="mt-1 max-w-56 text-xs text-[#FFB3C1]">{row.original.error}</p>}
      </span>
    ),
  },
  {
    id: 'reach',
    header: 'Phones',
    meta: { className: 'text-right' },
    cell: ({ row }) => {
      const n = row.original;
      return (
        <span className="whitespace-nowrap tabular">
          <span className="font-bold">{formatNumber(n.sent_count)}</span>
          <span className="text-soft"> of {formatNumber(n.device_count)} delivered</span>
          {n.failed_count > 0 && <span className="block text-xs text-[#FFB3C1]">{formatNumber(n.failed_count)} failed</span>}
          {n.dead_count > 0 && <span className="block text-xs text-mute">{formatNumber(n.dead_count)} uninstalled</span>}
        </span>
      );
    },
  },
  { id: 'by', header: 'Sent by', cell: ({ row }) => row.original.created_by_admin_name ?? <span className="text-mute">—</span> },
  { id: 'time', header: 'Sent', cell: ({ row }) => <ExactTime value={row.original.created_at} /> },
];

/** How it looks on a phone's lock screen. */
function PhonePreview({ title, body }: { title: string; body: string }) {
  return (
    <div aria-label="Preview" className="rounded-2xl border border-line/60 bg-night/70 p-3">
      <div className="flex items-start gap-3">
        <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand text-white">
          <Bell className="size-4" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="text-xs text-mute">EmoTalker · now</p>
          <p className="truncate font-bold">{title || 'Title'}</p>
          <p className="line-clamp-3 text-sm text-soft">{body || 'Your message'}</p>
        </div>
      </div>
    </div>
  );
}

function Composer() {
  const [params] = useSearchParams();
  const qc = useQueryClient();
  const prefillUser = params.get('user') ?? '';
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [audience, setAudience] = useState<Audience>(prefillUser ? 'user' : 'everyone');
  const [userId, setUserId] = useState(prefillUser);
  const [platform, setPlatform] = useState<Platform>('all');
  const [linkChoice, setLinkChoice] = useState(NO_LINK);
  const [hostId, setHostId] = useState('');
  const [confirming, setConfirming] = useState(false);

  const links = useQuery({ queryKey: ['notifications', 'links'], queryFn: ({ signal }) => notificationLinks(signal), staleTime: Infinity });

  const userOk = audience !== 'user' || UUID_RE.test(userId.trim());
  // Debounce a string: a new object each render would never settle.
  const targetKey = useDebounce(JSON.stringify({ audience, platform, user_id: audience === 'user' ? userId.trim() : null }), 300);
  const target = JSON.parse(targetKey) as { audience: Audience; platform: Platform; user_id: string | null };
  const count = useQuery({
    queryKey: ['notifications', 'audience', targetKey],
    queryFn: ({ signal }) => countAudience(target, signal),
    enabled: target.audience !== 'user' || UUID_RE.test(target.user_id ?? ''),
    placeholderData: keepPreviousData,
  });
  const reach = userOk ? count.data?.data : undefined;

  const link = linkChoice === NO_LINK ? null : linkChoice === HOST_PROFILE ? `/hosts/${hostId.trim()}` : linkChoice;
  const linkOk = linkChoice !== HOST_PROFILE || UUID_RE.test(hostId.trim());
  const ready = title.trim() && body.trim() && userOk && linkOk && (reach?.devices ?? 0) > 0;

  const send = useMutation({
    mutationFn: () =>
      sendNotification({ title: title.trim(), body: body.trim(), link, audience, platform, user_id: audience === 'user' ? userId.trim() : null }),
    onSuccess: (r) => {
      toast.success(`Sending to ${formatNumber(r.data.device_count)} phones`);
      setTitle('');
      setBody('');
      void qc.invalidateQueries({ queryKey: ['notifications', 'list'] });
    },
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>New notification</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          className="grid gap-6 lg:grid-cols-[1fr_320px]"
          onSubmit={(e) => {
            e.preventDefault();
            if (ready) setConfirming(true);
          }}
        >
          <div className="space-y-4">
            <div className="space-y-1.5">
              <div className="flex justify-between">
                <Label htmlFor="n-title">Title</Label>
                <span className="text-xs text-mute tabular">
                  {title.length}/{TITLE_MAX}
                </span>
              </div>
              <Input id="n-title" value={title} maxLength={TITLE_MAX} onChange={(e) => setTitle(e.target.value)} placeholder="Weekend offer" />
            </div>
            <div className="space-y-1.5">
              <div className="flex justify-between">
                <Label htmlFor="n-body">Message</Label>
                <span className="text-xs text-mute tabular">
                  {body.length}/{BODY_MAX}
                </span>
              </div>
              <Textarea
                id="n-body"
                value={body}
                maxLength={BODY_MAX}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Get 20% extra coins on every pack until Sunday."
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="n-audience">Send to</Label>
                <Select value={audience} onValueChange={(v) => setAudience(v as Audience)}>
                  <SelectTrigger id="n-audience" aria-label="Send to">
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
                <Label htmlFor="n-platform">Phones</Label>
                <Select value={platform} onValueChange={(v) => setPlatform(v as Platform)}>
                  <SelectTrigger id="n-platform" aria-label="Phones">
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
            </div>
            {audience === 'user' && (
              <div className="space-y-1.5">
                <Label htmlFor="n-user">User ID</Label>
                <Input
                  id="n-user"
                  value={userId}
                  onChange={(e) => setUserId(e.target.value)}
                  placeholder="Copy it from the user's profile"
                  aria-invalid={userId.trim() !== '' && !userOk}
                  className="font-mono"
                />
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="n-link">When tapped, open</Label>
                <Select value={linkChoice} onValueChange={setLinkChoice}>
                  <SelectTrigger id="n-link" aria-label="When tapped, open">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_LINK}>The app (no particular screen)</SelectItem>
                    {(links.data?.data ?? []).map((l) => (
                      <SelectItem key={l.path} value={l.path}>
                        {l.label}
                      </SelectItem>
                    ))}
                    <SelectItem value={HOST_PROFILE}>A host's profile</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {linkChoice === HOST_PROFILE && (
                <div className="space-y-1.5">
                  <Label htmlFor="n-host">Host ID</Label>
                  <Input
                    id="n-host"
                    value={hostId}
                    onChange={(e) => setHostId(e.target.value)}
                    aria-invalid={hostId.trim() !== '' && !linkOk}
                    className="font-mono"
                  />
                </div>
              )}
            </div>
          </div>

          <div className="space-y-4">
            <PhonePreview title={title} body={body} />
            <p className="text-sm text-soft" aria-live="polite">
              {!userOk
                ? 'Enter the user ID.'
                : reach
                  ? reach.devices === 0
                    ? 'Nobody here has a phone that can get notifications.'
                    : `Reaches ${formatNumber(reach.users)} ${reach.users === 1 ? 'user' : 'users'} on ${formatNumber(reach.devices)} ${reach.devices === 1 ? 'phone' : 'phones'} (${formatNumber(reach.android_devices)} Android, ${formatNumber(reach.ios_devices)} iPhone).`
                  : 'Counting…'}
            </p>
            <Button type="submit" variant="primary" className="w-full" disabled={!ready || send.isPending}>
              <Send /> Send notification
            </Button>
          </div>
        </form>
        <ConfirmDialog
          open={confirming}
          onOpenChange={setConfirming}
          title="Send this notification?"
          description={`“${title.trim()}” goes to ${formatNumber(reach?.devices ?? 0)} phones right away. It can't be taken back.`}
          confirmLabel={`Send to ${formatNumber(reach?.devices ?? 0)} phones`}
          onConfirm={async () => {
            try {
              await send.mutateAsync();
            } catch (error) {
              toastError(error, 'Not sent');
              throw error;
            }
          }}
        />
      </CardContent>
    </Card>
  );
}

function History() {
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const q = useQuery({
    queryKey: ['notifications', 'list', page, limit],
    queryFn: ({ signal }) => listNotifications({ page, limit }, signal),
    placeholderData: keepPreviousData,
    // Counts fill in while a notification is still sending.
    refetchInterval: (query) => (query.state.data?.data.items.some((n) => n.status === 'sending') ? 3000 : false),
  });
  const d = q.data?.data;
  return (
    <>
      <DataTable
        caption="Sent notifications"
        columns={columns}
        data={d?.items}
        isLoading={q.isLoading}
        error={q.error}
        onRetry={() => q.refetch()}
        getRowId={(n) => n.id}
        empty={<EmptyState title="Nothing sent yet" hint="Notifications you send show here with how many phones got them." />}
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
    </>
  );
}

export function NotificationsPage() {
  const canSend = useCan('notifications.send');
  return (
    <>
      <PageHeader title="Push notifications" description="Send a notification to app users' phones and see what was sent." />
      <div className="space-y-6">
        {canSend && <Composer />}
        <History />
      </div>
    </>
  );
}
