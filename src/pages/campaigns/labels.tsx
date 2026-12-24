import type { CampaignQualification, CampaignStatus, CampaignType, RecipientMode } from '@/api/campaigns';
import { Pill, type Tone } from '@/components/common/Pill';
import { humanize } from '@/lib/format';

export const STATUS_LABELS: Record<CampaignStatus, { label: string; tone: Tone }> = {
  draft: { label: 'Draft', tone: 'mute' },
  active: { label: 'Active', tone: 'lagoon' },
  paused: { label: 'Paused', tone: 'marigold' },
  completed: { label: 'Completed', tone: 'lilac' },
  archived: { label: 'Archived', tone: 'mute' },
};

export function CampaignStatusPill({ status }: { status: CampaignStatus }) {
  const s = STATUS_LABELS[status] ?? { label: humanize(status), tone: 'mute' as Tone };
  return <Pill tone={s.tone}>{s.label}</Pill>;
}

export const TYPE_LABELS: Record<CampaignType, string> = {
  qr_marketing: 'QR code',
  influencer: 'Influencer',
  social_media: 'Social media',
  college: 'College',
  affiliate: 'Affiliate',
  offline: 'Offline',
  other: 'Other',
};

export const RECIPIENT_LABELS: Record<RecipientMode, { label: string; hint: string }> = {
  designated_account: { label: 'A company or partner account', hint: 'e.g. the EmoTalker marketing account' },
  beneficiary_account: { label: "The campaign owner's own account", hint: "e.g. the influencer's EmoTalker account" },
  none: { label: 'Nobody', hint: 'Only the new user can be rewarded' },
};

export const CAMPAIGN_QUALIFICATION_LABELS: Record<CampaignQualification, string> = {
  paid_call_purchased_coins: 'Makes a paid call with coins they bought',
  paid_call: 'Makes any paid call',
  first_purchase: 'Buys coins for the first time',
  registration: 'Signs up (no further action)',
};

export const ACTION_LABELS = {
  activate: 'Activate',
  pause: 'Pause',
  complete: 'Complete',
  archive: 'Archive',
} as const;

export const OUTCOME_LABELS: Record<string, string> = {
  referred: 'Referred',
  tracked: 'Counted (no rewards)',
  not_eligible: 'Not eligible',
  limit_reached: 'Over a limit',
  campaign_inactive: 'Campaign not active',
};

export const EVENT_LABELS: Record<string, string> = {
  link_opened: 'Link opened',
  first_open: 'App first opened',
  install_attributed: 'Install attributed',
  registration_completed: 'Signed up',
  qualified: 'Qualified',
  reward_credited: 'Reward credited',
  rejected: 'Rejected',
  expired: 'Expired',
};
