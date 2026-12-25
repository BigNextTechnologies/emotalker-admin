import { useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Download, Smartphone } from 'lucide-react';
import { getCallDiagnostics, type CallDiagnostics, type DiagnosticLine, type DiagnosticParty, type DiagnosticSession } from '@/api/callDiagnostics';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, ErrorState, PageLoader } from '@/components/common/States';
import { ExactTime } from '@/components/common/DateTime';
import { IdChip } from '@/components/common/CopyButton';
import { Pill, type Tone } from '@/components/common/Pill';
import { formatNumber, humanize } from '@/lib/format';
import { cn } from '@/lib/utils';

const ALL = 'all';
const LEVELS = ['debug', 'info', 'warning', 'error'] as const;
type Level = (typeof LEVELS)[number];
type Phone = 'caller' | 'host';

const levelTone: Record<string, Tone> = { debug: 'mute', info: 'cream', warning: 'marigold', error: 'rose' };
const phoneTone: Record<string, Tone> = { caller: 'lagoon', host: 'lilac' };

const istTime = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  fractionalSecondDigits: 3,
  hour12: false,
});

/** Time of day in IST with milliseconds, so lines from both phones can be lined up. */
export function lineTime(value: string): string {
  return istTime.format(new Date(value));
}

/** Seconds since the first line, like "+12.4s". */
export function offset(value: string, start: number): string {
  const s = (new Date(value).getTime() - start) / 1000;
  return `+${s.toFixed(1)}s`;
}

function levelRank(level: string): number {
  const i = LEVELS.indexOf(level as Level);
  return i < 0 ? 1 : i;
}

function deviceLabel(s: DiagnosticSession): string {
  return [s.device_model, s.os_version, s.app_version && `app ${s.app_version}`].filter(Boolean).join(' · ') || humanize(s.platform);
}

/** Plain text for sharing with a developer: one line per log line. */
export function logsAsText(d: CallDiagnostics, lines: DiagnosticLine[]): string {
  const head = [
    `Call ${d.call_id} (${d.call_type}, ${d.status}${d.end_reason ? `, ${d.end_reason}` : ''})`,
    ...d.sessions.map((s) => `${s.role} phone: ${deviceLabel(s)} [session ${s.session_id}]`),
    '',
  ];
  const body = lines.map((l) => {
    const details = l.details && Object.keys(l.details).length > 0 ? ` ${JSON.stringify(l.details)}` : '';
    return `${l.logged_at} ${l.role.padEnd(6)} ${l.level.toUpperCase().padEnd(7)} [${l.category}] ${l.message}${details}`;
  });
  return [...head, ...body].join('\n') + '\n';
}

function Party({ role, party, sessions }: { role: Phone; party: DiagnosticParty; sessions: DiagnosticSession[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Pill tone={phoneTone[role]}>{role === 'caller' ? 'Caller' : 'Host'}</Pill>
          {party.user_id ? (
            <Link to={`/users/${party.user_id}`} className="truncate hover:underline">
              {party.name || party.email || 'No name'}
            </Link>
          ) : (
            <span className="text-mute">Unknown user</span>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {sessions.length === 0 ? (
          <p className="text-sm text-soft">
            This phone sent no logs. It may be running an app version from before call logs, or it lost its connection before it could
            upload them.
          </p>
        ) : (
          sessions.map((s) => (
            <div key={s.session_id} className="rounded-md border border-line/60 p-3 text-sm">
              <p className="flex items-center gap-2 font-bold">
                <Smartphone className="size-4 text-soft" aria-hidden />
                {deviceLabel(s)}
              </p>
              <p className="mt-1 text-soft">
                {formatNumber(s.line_count)} lines
                {s.error_count > 0 && <span className="text-[#FFB3C1]"> · {formatNumber(s.error_count)} errors</span>}
                {s.warning_count > 0 && <span className="text-[#FFD98A]"> · {formatNumber(s.warning_count)} warnings</span>}
                {sessions.length > 1 && <> · session {s.session_id.slice(0, 8)}</>}
              </p>
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}

function Timeline({ data }: { data: CallDiagnostics }) {
  const [phone, setPhone] = useState<string>(ALL);
  const [minLevel, setMinLevel] = useState<string>('debug');
  const [category, setCategory] = useState<string>(ALL);
  const [search, setSearch] = useState('');

  const categories = useMemo(() => [...new Set(data.lines.map((l) => l.category))].sort(), [data.lines]);
  const first = data.lines[0];
  const start = first ? new Date(first.logged_at).getTime() : 0;
  const needle = search.trim().toLowerCase();
  const lines = data.lines.filter(
    (l) =>
      (phone === ALL || l.role === phone) &&
      levelRank(l.level) >= levelRank(minLevel) &&
      (category === ALL || l.category === category) &&
      (!needle || l.message.toLowerCase().includes(needle) || JSON.stringify(l.details ?? {}).toLowerCase().includes(needle)),
  );

  function download() {
    const blob = new Blob([logsAsText(data, lines)], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `call-${data.call_id}-logs.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <CardTitle>Timeline</CardTitle>
        <Button size="sm" variant="ghost" onClick={download} disabled={lines.length === 0}>
          <Download /> Download as text
        </Button>
      </CardHeader>
      <CardContent>
        <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <Label htmlFor="log-phone">Phone</Label>
            <Select value={phone} onValueChange={setPhone}>
              <SelectTrigger id="log-phone" aria-label="Phone">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Both phones</SelectItem>
                <SelectItem value="caller">Caller</SelectItem>
                <SelectItem value="host">Host</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="log-level">Level</Label>
            <Select value={minLevel} onValueChange={setMinLevel}>
              <SelectTrigger id="log-level" aria-label="Level">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="debug">Everything</SelectItem>
                <SelectItem value="info">Info and above</SelectItem>
                <SelectItem value="warning">Warnings and errors</SelectItem>
                <SelectItem value="error">Errors only</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="log-category">Category</Label>
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger id="log-category" aria-label="Category">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Any category</SelectItem>
                {categories.map((c) => (
                  <SelectItem key={c} value={c}>
                    {humanize(c)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="log-search">Search</Label>
            <Input id="log-search" type="search" placeholder="microphone, token, ICE…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
        </div>

        {data.truncated && (
          <p className="mb-3 rounded-md border border-marigold/40 bg-marigold/[.08] p-3 text-sm text-[#FFD98A]">
            This call has more lines than the panel shows at once. The first lines are shown.
          </p>
        )}

        {lines.length === 0 ? (
          <EmptyState title="No lines match" hint="Change the filters above." />
        ) : (
          <ol aria-label="Call log lines" className="divide-y divide-line/50 font-mono text-[13px]">
            {lines.map((l) => (
              <li key={l.id} className={cn('grid grid-cols-[auto_auto_1fr] items-start gap-x-3 gap-y-1 py-2', l.level === 'error' && 'bg-rose/[.06]')}>
                <span className="whitespace-nowrap text-soft tabular" title={l.logged_at}>
                  {lineTime(l.logged_at)} <span className="text-mute">{offset(l.logged_at, start)}</span>
                </span>
                <span className="flex flex-wrap gap-1">
                  <Pill tone={phoneTone[l.role] ?? 'mute'}>{l.role === 'caller' ? 'Caller' : 'Host'}</Pill>
                  <Pill tone={levelTone[l.level] ?? 'mute'}>{l.level}</Pill>
                  <Pill tone="mute">{l.category}</Pill>
                </span>
                <span className={cn('min-w-0 whitespace-pre-wrap break-words', l.level === 'debug' && 'text-soft')}>
                  {l.message}
                  {l.details && Object.keys(l.details).length > 0 && (
                    <details className="mt-1">
                      <summary className="cursor-pointer text-xs text-soft">Details</summary>
                      <pre className="mt-1 overflow-x-auto rounded bg-night/60 p-2 text-xs">{JSON.stringify(l.details, null, 2)}</pre>
                    </details>
                  )}
                </span>
              </li>
            ))}
          </ol>
        )}
        <p className="mt-3 text-xs text-mute">
          Showing {formatNumber(lines.length)} of {formatNumber(data.lines.length)} lines. Times are each phone's own clock, in IST.
        </p>
      </CardContent>
    </Card>
  );
}

export function CallLogsPage() {
  const { callId = '' } = useParams();
  const [params] = useSearchParams();
  const backTo = params.get('user');
  const q = useQuery({
    queryKey: ['calls', callId, 'diagnostics'],
    queryFn: ({ signal }) => getCallDiagnostics(callId, signal),
  });
  const d = q.data?.data;

  return (
    <>
      <PageHeader
        title="Call logs"
        description="What each phone recorded during this call: permissions, connection steps, media and errors."
        actions={
          backTo ? (
            <Button asChild size="sm" variant="ghost">
              <Link to={`/users/${backTo}`}>
                <ArrowLeft /> Back to user
              </Link>
            </Button>
          ) : undefined
        }
      />
      {q.isLoading ? (
        <PageLoader />
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : d ? (
        <div className="space-y-4">
          <Card>
            <CardContent className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
              <span>
                Call <IdChip id={d.call_id} />
              </span>
              <span>{humanize(d.call_type)}</span>
              <span>
                {humanize(d.status)}
                {d.end_reason && <span className="text-soft"> · {humanize(d.end_reason)}</span>}
              </span>
              <span className="text-soft">
                Started <ExactTime value={d.created_at} />
              </span>
              <span className="text-soft">
                Connected {d.connected_at ? <ExactTime value={d.connected_at} /> : 'never'}
              </span>
              <span className="text-soft">
                Ended <ExactTime value={d.ended_at} />
              </span>
            </CardContent>
          </Card>
          <div className="grid gap-4 md:grid-cols-2">
            <Party role="caller" party={d.caller} sessions={d.sessions.filter((s) => s.role === 'caller')} />
            <Party role="host" party={d.host} sessions={d.sessions.filter((s) => s.role === 'host')} />
          </div>
          {d.lines.length === 0 ? (
            <EmptyState title="No logs for this call" hint="Phones running an older app version, or calls older than 30 days, have no logs." />
          ) : (
            <Timeline data={d} />
          )}
        </div>
      ) : null}
    </>
  );
}
