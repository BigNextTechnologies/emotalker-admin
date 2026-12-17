import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type Tone = 'lagoon' | 'mute' | 'rose' | 'marigold' | 'lilac' | 'cream';

// Tinted 12% background + 40% border + light text, like the landing page's "pill".
const tones: Record<Tone, string> = {
  lagoon: 'bg-lagoon/[.12] border-lagoon/40 text-[#8FE6DC]',
  mute: 'bg-mute/[.12] border-mute/40 text-soft',
  rose: 'bg-rose/[.12] border-rose/40 text-[#FFB3C1]',
  marigold: 'bg-marigold/[.12] border-marigold/40 text-[#FFD98A]',
  lilac: 'bg-lilac/[.12] border-lilac/40 text-[#CDBDFF]',
  cream: 'bg-cream/[.08] border-cream/30 text-cream',
};

export function Pill({ tone = 'mute', children, className, icon }: { tone?: Tone; children: ReactNode; className?: string; icon?: ReactNode }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-pill border px-2.5 py-0.5 text-xs font-bold [&_svg]:size-3.5',
        tones[tone],
        className,
      )}
    >
      {icon}
      {children}
    </span>
  );
}

const USER_STATUS: Record<string, { tone: Tone; label: string }> = {
  active: { tone: 'lagoon', label: 'Active' },
  inactive: { tone: 'mute', label: 'Inactive' },
  blocked: { tone: 'rose', label: 'Blocked' },
  deleted: { tone: 'mute', label: 'Deleted' },
};

export function UserStatusPill({ status }: { status: string }) {
  const s = USER_STATUS[status] ?? { tone: 'mute' as Tone, label: status };
  return <Pill tone={s.tone}>{s.label}</Pill>;
}

const REPORT_STATUS: Record<string, { tone: Tone; label: string }> = {
  pending: { tone: 'marigold', label: 'Pending' },
  under_review: { tone: 'lilac', label: 'Under review' },
  resolved: { tone: 'lagoon', label: 'Resolved' },
  dismissed: { tone: 'mute', label: 'Dismissed' },
};

export function ReportStatusPill({ status }: { status: string }) {
  const s = REPORT_STATUS[status] ?? { tone: 'mute' as Tone, label: status };
  return <Pill tone={s.tone}>{s.label}</Pill>;
}

export function ActivePill({ active }: { active: boolean }) {
  return <Pill tone={active ? 'lagoon' : 'mute'}>{active ? 'Active' : 'Inactive'}</Pill>;
}
