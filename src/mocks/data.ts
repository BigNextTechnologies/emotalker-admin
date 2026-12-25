/**
 * Fake data for development (VITE_USE_MOCKS=true) and tests. Never bundled into production builds.
 * Every value is invented. Shapes follow the generated API types.
 */
import type { Schemas } from '@/api/types';

type Admin = Schemas['AdminPublic'] & { password: string };
type UserDetail = Schemas['AdminAppUserDetail'];

export const MOCK_PASSWORD = 'password123';

const iso = (daysAgo: number, hour = 10) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - daysAgo);
  d.setUTCHours(hour, 15, 0, 0);
  return d.toISOString();
};

function uuid(n: number, prefix = '0000'): string {
  const hex = n.toString(16).padStart(12, '0');
  return `${prefix.padEnd(8, '0')}-0000-4000-8000-${hex}`;
}

export function seedAdmins(): Admin[] {
  return [
    { id: uuid(1, 'a0'), email: 'super@emotalker.test', name: 'Asha Super', role: 'super_admin', is_active: true, last_login_at: iso(0), password: MOCK_PASSWORD },
    { id: uuid(2, 'a0'), email: 'support@emotalker.test', name: 'Ravi Support', role: 'support', is_active: true, last_login_at: iso(2), password: MOCK_PASSWORD },
    { id: uuid(3, 'a0'), email: 'finance@emotalker.test', name: 'Meera Finance', role: 'finance', is_active: true, last_login_at: iso(5), password: MOCK_PASSWORD },
    { id: uuid(4, 'a0'), email: 'admin@emotalker.test', name: 'Kiran Admin', role: 'admin', is_active: true, last_login_at: null, password: MOCK_PASSWORD },
    { id: uuid(5, 'a0'), email: 'old@emotalker.test', name: 'Former Staff', role: 'support', is_active: false, last_login_at: iso(90), password: MOCK_PASSWORD },
  ];
}

const FIRST = ['Anjali', 'Rahul', 'Divya', 'Arjun', 'Lakshmi', 'Vikram', 'Sneha', 'Karthik', 'Priya', 'Nikhil', 'Fathima', 'Joseph'];
const LAST = ['Nair', 'Reddy', 'Iyer', 'Sharma', 'Menon', 'Rao', 'Pillai', 'Das', 'Kumar', 'Shetty'];
const LANGS = ['en', 'ml', 'kn', 'hi', 'ta', 'te'];

export function seedUsers(count = 57): UserDetail[] {
  return Array.from({ length: count }, (_, i) => {
    const first = FIRST[i % FIRST.length]!;
    const last = LAST[i % LAST.length]!;
    const status = i % 17 === 3 ? 'blocked' : i % 13 === 5 ? 'inactive' : i % 29 === 7 ? 'deleted' : 'active';
    const balance = i % 3 === 0 ? 0 : (i * 37) % 900;
    const deleted = status === 'deleted';
    const id = uuid(i + 1, 'b0');
    return {
      id,
      name: deleted ? 'Deleted user' : `${first} ${last}`,
      email: deleted ? `deleted+${id}@invalid.talkbee` : `${first.toLowerCase()}.${last.toLowerCase()}${i}@example.com`,
      phone: deleted || i % 4 === 0 ? null : `+91 98${String(10000000 + i * 7919).slice(0, 8)}`,
      status,
      preferred_language: LANGS[i % LANGS.length]!,
      created_at: iso(i % 20, 8 + (i % 10)),
      has_wallet_balance: balance > 0,
      username: deleted ? `deleted-${id}` : `${first.toLowerCase()}${i}`,
      profile_picture: null,
      date_of_birth: deleted ? null : `199${i % 10}-0${(i % 9) + 1}-1${i % 9}`,
      gender: deleted ? null : i % 2 ? 'female' : 'male',
      bio: deleted ? null : i % 5 === 0 ? 'Loves long chats about films and food.' : null,
      wallet_balance_coins: balance,
      call_count: (i * 3) % 41,
      call_minutes: ((i * 17) % 300) + 0.5,
      referral: { active_codes: deleted ? [] : [`ET${(1000 + i).toString(36).toUpperCase()}`], referred_by_user_id: i > 3 && i % 6 === 0 ? uuid(1, 'b0') : null, referred_users_count: i % 4 },
      reports_against_user_count: i % 11 === 0 ? 2 : 0,
      last_login_at: deleted ? null : iso(i % 9),
    };
  });
}

export function seedCalls(userId: string, n = 12): Schemas['AdminUserCallItem'][] {
  return Array.from({ length: n }, (_, i) => ({
    id: uuid(i + 1, 'c0'),
    call_type: i % 3 === 0 ? 'video' : 'audio',
    status: i % 5 === 4 ? 'missed' : 'ended',
    caller_id: userId,
    host_id: uuid((i % 4) + 1, 'h0'),
    duration_seconds: i % 5 === 4 ? 0 : 60 + i * 47,
    coins_charged: i % 5 === 4 ? 0 : 10 + i * 4,
    started_at: iso(i, 18),
    connected_at: iso(i, 18),
    ended_at: iso(i, 19),
    created_at: iso(i, 18),
    end_reason: i % 5 === 4 ? 'no_answer' : 'caller_hangup',
    diagnostic_line_count: i === 0 ? 6 : 0,
    diagnostic_error_count: i === 0 ? 1 : 0,
  }));
}

export function seedTransactions(n = 9): Schemas['AdminUserTransactionItem'][] {
  let bal = 500;
  return Array.from({ length: n }, (_, i) => {
    const credit = i % 3 === 0;
    const amount = credit ? 200 : 25 + i * 3;
    const before = bal;
    bal = credit ? bal + amount : bal - amount;
    return {
      id: uuid(i + 1, 't0'),
      wallet_id: uuid(1, 'w0'),
      call_id: credit ? null : uuid(i + 1, 'c0'),
      transaction_type: credit ? 'purchase' : 'call_charge',
      amount_coins: credit ? amount : -amount,
      balance_before: before,
      balance_after: bal,
      description: credit ? 'Coin pack purchase' : 'Call charge',
      created_at: iso(i, 12),
    };
  });
}

export function seedAudit(admins: Admin[], users: UserDetail[]): Schemas['AuditEntry'][] {
  const actions: [string, string][] = [['user.block', 'user'], ['user.update', 'user'], ['admin.update', 'admin'], ['user.list', 'user_search'], ['offers.settings.update', 'offer_settings']];
  return Array.from({ length: 64 }, (_, i) => {
    const [action, type] = actions[i % actions.length]!;
    const target = type === 'user' ? users[i % users.length]!.id : type === 'admin' ? admins[1]!.id : type === 'offer_settings' ? '1' : null;
    return {
      id: uuid(i + 1, 'e0'),
      admin_id: admins[i % 2 === 0 ? 0 : 1]!.id,
      action,
      target_type: type,
      target_id: target,
      before_json: action === 'user.list' ? null : action === 'admin.update' ? { role: 'support', is_active: true } : { status: 'active', name: 'Old name' },
      after_json: action === 'user.list' ? { search: 'nair', page: 1 } : action === 'admin.update' ? { role: 'finance', is_active: true } : { status: 'blocked', name: 'Old name', reason: 'Spam calls' },
      ip_address: `10.0.0.${(i % 20) + 1}`,
      created_at: iso(Math.floor(i / 4), (i % 12) + 6),
    };
  });
}

export function seedOffers() {
  const rules: Schemas['OfferRuleData'][] = ['low_balance', 'lapsed_caller', 'first_purchase', 'high_value'].map((k, i) => ({
    rule_key: k,
    is_enabled: i !== 3,
    priority: 100 - i * 10,
    bonus_percentage: String(10 + i * 5) + '.00',
    discount_percentage: String(i * 5) + '.00',
    max_bonus_coins: i === 2 ? null : 500,
    validity_minutes: 1440,
    cooldown_hours: 72,
    eligible_package_ids: null,
    thresholds: { min_balance_coins: 20 * (i + 1), inactive_days: 7 },
    title_template: null,
    description_template: null,
    updated_at: iso(i + 1),
  }));
  const settings: Schemas['OfferSettingsData'] = {
    is_enabled: true,
    max_offers_per_user_per_day: 2,
    max_active_offers_per_user: 1,
    max_conversions_per_user_per_30_days: 4,
    max_bonus_coins: 1500,
    max_discount_percentage: '40.00',
    min_final_price: '29.00',
    min_calls_for_eligibility: 1,
    generation_interval_minutes: 60,
    last_generation_started_at: iso(0, 9),
    last_generation_completed_at: iso(0, 9),
  };
  const campaigns: Schemas['PromotionalOfferData'][] = rules.map((r, i) => ({
    id: uuid(i + 1, 'p0'),
    title: `${r.rule_key.replace('_', ' ')} pack`,
    description: 'Extra coins on the 500-coin pack',
    offer_type: i % 2 ? 'discount' : 'bonus',
    package_id: uuid(1, 'k0'),
    original_price: '199.00',
    discounted_price: i % 2 ? '149.00' : null,
    bonus_coins: i % 2 ? 0 : 100,
    discount_percentage: i % 2 ? '25.00' : '0.00',
    target_rule: r.rule_key,
    is_active: i !== 3,
    created_at: iso(30),
    updated_at: iso(2),
  }));
  const analytics: Schemas['OfferAnalyticsData'] = {
    date_from: null,
    date_to: null,
    total_generated: 1240,
    active: 87,
    viewed: 980,
    clicked: 412,
    converted: 133,
    expired: 640,
    dismissed: 180,
    cancelled: 12,
    click_through_rate: 0.4204,
    conversion_rate: 0.1357,
    generated_conversion_rate: 0.1073,
    promotional_coins_distributed: 13300,
    revenue: 25867,
    discount_given: 4210,
    rules: rules.map((r, i) => ({
      rule_key: r.rule_key,
      generated: 500 - i * 110,
      viewed: 400 - i * 90,
      clicked: 170 - i * 40,
      converted: 60 - i * 15,
      expired: 200 - i * 40,
      dismissed: 60 - i * 10,
      click_through_rate: 0.42,
      conversion_rate: 0.15,
      revenue: 11000 - i * 3000,
      promotional_coins: 6000 - i * 1500,
    })),
  };
  return { rules, settings, campaigns, analytics };
}

export function seedReports(users: UserDetail[]): Schemas['AdminReportDetail'][] {
  const reasons: Schemas['ReportReason'][] = ['harassment', 'spam', 'underage_user', 'fraud', 'abusive_language', 'fake_profile'];
  const statuses: Schemas['ReportStatus'][] = ['pending', 'pending', 'under_review', 'resolved', 'dismissed'];
  return Array.from({ length: 14 }, (_, i) => {
    const a = users[i]!;
    const b = users[i + 10]!;
    return {
      id: uuid(i + 1, 'r0'),
      reporter: { id: a.id, name: a.name, profile_picture: null, is_active: true },
      reported_user: { id: b.id, name: b.name, profile_picture: null, is_active: b.status === 'active' },
      call_id: i % 2 ? uuid(i + 1, 'c0') : null,
      reason: reasons[i % reasons.length]!,
      status: statuses[i % statuses.length]!,
      reviewed_by: null,
      reviewed_at: null,
      created_at: iso(i),
      updated_at: iso(i),
      description: 'They were rude on the call.',
      admin_notes: null,
    };
  });
}

type Kyc = Schemas['AdminKycData'];
type NameMatch = Kyc['pan_upi_name_match_result'];

/** KYC per user id, cycling through every overall status. Users at i % 5 === 1 have a stored PAN PDF. */
export function seedKyc(users: UserDetail[]): Map<string, Kyc> {
  const out = new Map<string, Kyc>();
  users.forEach((u, i) => {
    const name = (u.name ?? '').toUpperCase();
    const pan = (status: 'VERIFIED' | 'PENDING' | 'INVALID', method: 'DIGILOCKER' | 'DIRECT', match: NameMatch | null) => ({
      status,
      verification_method: method,
      masked_pan: status === 'PENDING' ? null : `XXXXXX${String(1000 + i).slice(-3)}${'ABCDEFGHJK'[i % 10]}`,
      name_match_result: match,
      verified_at: status === 'VERIFIED' ? iso(i % 7) : null,
      registered_name: status === 'PENDING' ? null : name,
    });
    const upi = (status: 'VALID' | 'INVALID', bankName: string | null, match: NameMatch | null) => ({
      status,
      vpa: `${(u.username ?? 'user').replace(/\W/g, '')}@okaxis`,
      name_match_result: match,
      verified_at: status === 'VALID' ? iso(i % 7, 11) : null,
      name_at_bank: bankName,
    });
    const k = i % 5;
    if (u.status === 'deleted' || k === 0) {
      out.set(u.id, { pan: null, upi: null, pan_upi_name_match_result: 'UNAVAILABLE', kyc_status: 'NOT_STARTED', has_pan_document: false });
    } else if (k === 1) {
      out.set(u.id, { pan: pan('VERIFIED', 'DIGILOCKER', 'EXACT_MATCH'), upi: upi('VALID', name, 'MATCH'), pan_upi_name_match_result: 'EXACT_MATCH', kyc_status: 'VERIFIED', has_pan_document: true });
    } else if (k === 2) {
      out.set(u.id, { pan: pan('VERIFIED', 'DIRECT', 'MATCH'), upi: null, pan_upi_name_match_result: 'UNAVAILABLE', kyc_status: 'PARTIALLY_VERIFIED', has_pan_document: false });
    } else if (k === 3) {
      out.set(u.id, { pan: pan('PENDING', 'DIGILOCKER', null), upi: null, pan_upi_name_match_result: 'UNAVAILABLE', kyc_status: 'PENDING', has_pan_document: false });
    } else {
      out.set(u.id, { pan: pan('INVALID', 'DIRECT', 'NO_MATCH'), upi: upi('INVALID', null, null), pan_upi_name_match_result: 'UNAVAILABLE', kyc_status: 'NOT_VERIFIED', has_pan_document: false });
    }
  });
  return out;
}

/** A tiny valid one-page PDF so the PAN viewer has something to render. */
export function mockPanPdf(name: string): Uint8Array {
  return samplePdf(`INCOME TAX DEPARTMENT - SAMPLE PAN - ${name}`);
}

/** A tiny valid one-page PDF showing one line of text. */
export function samplePdf(line: string): Uint8Array {
  const text = line.replace(/[()\\]/g, '');
  const stream = `BT /F1 14 Tf 40 120 Td (${text}) Tj ET`;
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 250] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let body = '%PDF-1.4\n';
  const offsets: number[] = [];
  objs.forEach((o, n) => {
    offsets.push(body.length);
    body += `${n + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = body.length;
  body += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  body += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(body);
}

type Payout = Schemas['AdminPayoutData'];
export interface MockEarning {
  id: string;
  call_id: string;
  billing_interval: number;
  coins_earned: number;
  amount_paise: number;
  reversed: boolean;
  available_at: string;
  created_at: string;
}
export interface MockHost {
  host_id: string;
  user_id: string;
  display_name: string | null;
  earnings: MockEarning[];
}

const inr = (paise: number) => (paise / 100).toFixed(2);
const at = (daysAgo: number, hour = 10) => iso(daysAgo, hour);

/** Hosts are the users at i % 5 === 1 or 2 (KYC verified / partially verified), skipping deleted ones. */
export function seedHosts(users: UserDetail[]): MockHost[] {
  return users
    .map((u, i) => ({ u, i }))
    .filter(({ u, i }) => u.status !== 'deleted' && (i % 5 === 1 || i % 5 === 2))
    .map(({ u, i }) => {
      const earnings: MockEarning[] = Array.from({ length: 6 + (i % 7) * 3 }, (_, n) => {
        const daysAgo = n * 2 + (i % 3);
        const created = new Date(at(daysAgo, 9 + (n % 8)));
        const available = new Date(created.getTime() + 7 * 86_400_000);
        return {
          id: uuid(i * 100 + n + 1, 'e0'),
          call_id: uuid(i * 100 + Math.floor(n / 3) + 1, 'c0'),
          billing_interval: n % 3,
          coins_earned: 5 + (n % 2) * 5,
          amount_paise: (5 + (n % 2) * 5) * 100 * (8 + (i % 5)),
          reversed: n === 4 && i % 2 === 0,
          available_at: available.toISOString(),
          created_at: created.toISOString(),
        };
      });
      return { host_id: uuid(i + 1, 'h0'), user_id: u.id, display_name: u.username, earnings };
    });
}

export function seedPayouts(hosts: MockHost[], users: UserDetail[]): Payout[] {
  const out: Payout[] = [];
  const statuses: Payout['status'][] = ['PENDING_APPROVAL', 'PAID', 'PROCESSING', 'REJECTED', 'FAILED', 'PAID', 'CANCELLED'];
  hosts.forEach((h, k) => {
    const user = users.find((u) => u.id === h.user_id)!;
    const vpa = `${(h.display_name ?? 'host').replace(/\W/g, '')}@okaxis`;
    const count = k % 3 === 0 ? 2 : 1;
    for (let j = 0; j < count; j++) {
      const status = statuses[(k + j * 3) % statuses.length]!;
      // Never two open payouts for one host, like the backend.
      if (j > 0 && (status === 'PENDING_APPROVAL' || status === 'PROCESSING')) continue;
      const amount = 50000 + ((k * 7919) % 40) * 1000;
      const created = at(j * 9 + (k % 4), 12);
      const reviewed = status === 'PENDING_APPROVAL' || status === 'CANCELLED' ? null : at(j * 9 + (k % 4), 15);
      out.push({
        id: uuid(k * 10 + j + 1, 'p0'),
        status,
        amount_paise: amount,
        amount_inr: inr(amount),
        currency: 'INR',
        destination_vpa: `${vpa.slice(0, 2)}***@okaxis`,
        utr: status === 'PAID' ? `UTR${400000 + k * 13 + j}` : null,
        failure_reason: status === 'FAILED' ? 'INVALID_BENE_VPA' : null,
        rejection_reason: status === 'REJECTED' ? 'UPI name does not match the PAN.' : null,
        created_at: created,
        reviewed_at: reviewed,
        processing_started_at: status === 'PAID' || status === 'PROCESSING' || status === 'FAILED' ? reviewed : null,
        completed_at: status === 'PAID' || status === 'FAILED' ? reviewed : null,
        updated_at: reviewed ?? created,
        host_id: h.host_id,
        user_id: h.user_id,
        transfer_id: `hp${uuid(k * 10 + j + 1, 'p0').replace(/-/g, '').slice(0, 30)}`,
        cf_transfer_id: reviewed && status !== 'REJECTED' ? String(9870000 + k * 10 + j) : null,
        provider_status: status === 'PAID' ? 'SUCCESS' : status === 'PROCESSING' ? 'PENDING' : status === 'FAILED' ? 'FAILED' : null,
        provider_status_code: status === 'PAID' ? 'COMPLETED' : status === 'PROCESSING' ? 'SENT_TO_BANK' : status === 'FAILED' ? 'INVALID_BENE_VPA' : null,
        environment: 'sandbox',
        vpa,
        beneficiary_name: (user.name ?? 'Host').toUpperCase(),
        reviewed_by_admin_id: reviewed ? uuid(3, 'a0') : null,
        last_checked_at: status === 'PROCESSING' ? reviewed : null,
      });
    }
  });
  return out.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

type ReferralDetail = Schemas['AdminReferralDetail'];
export type ReferralSettings = Schemas['ReferralSettingsData'];

export function seedReferralSettings(): ReferralSettings {
  return {
    enabled: true,
    referrer_reward_coins: 100,
    referred_user_reward_coins: 50,
    max_referrals_per_user: 50,
    minimum_account_age_days: 0,
    qualification_event: 'paid_call_purchased_coins',
    min_call_seconds: 60,
    claim_window_hours: 24,
    qualification_window_days: 30,
    campaign_start_at: null,
    campaign_end_at: null,
    max_attributions_per_ip_per_day: 5,
    max_referrals_per_referrer_per_day: 10,
    updated_at: iso(12),
  };
}

/** A spread of every status, with some qualified referrals held by the fraud checks. */
export function seedReferrals(users: UserDetail[]): ReferralDetail[] {
  const live = users.filter((u) => u.status === 'active');
  const statuses: ReferralDetail['status'][] = ['rewarded', 'qualified', 'registered', 'rewarded', 'pending', 'qualified', 'rejected', 'expired', 'rewarded', 'registered'];
  const sources = ['install_referrer', 'link', 'manual', 'signup'];
  const party = (u: UserDetail) => ({ user_id: u.id, name: u.name, email: u.email });
  return Array.from({ length: 34 }, (_, i) => {
    const referrer = live[i % 6]!;
    const referred = live[6 + (i % (live.length - 6))]!;
    const status = statuses[i % statuses.length]!;
    const flagged = status === 'qualified' || (status === 'rejected' && i % 2 === 0) || (status === 'rewarded' && i % 9 === 0);
    const created = at(i % 28, 9 + (i % 8));
    const qualified = status === 'qualified' || status === 'rewarded' ? at(Math.max(0, (i % 28) - 1), 18) : null;
    const rewarded = status === 'rewarded' ? qualified : null;
    const rewards: ReferralDetail['rewards'] = rewarded
      ? [
          { user_id: referrer.id, reward_type: 'referrer', coins: 100, status: 'credited', wallet_transaction_id: uuid(i + 1, 'w1'), created_at: rewarded },
          { user_id: referred.id, reward_type: 'referred', coins: 50, status: 'credited', wallet_transaction_id: uuid(i + 1, 'w2'), created_at: rewarded },
        ]
      : [];
    return {
      id: uuid(i + 1, 'r0'),
      kind: 'organic' as const,
      campaign_id: null,
      campaign_name: null,
      campaign_batch_id: null,
      snapshot_referrer_coins: null,
      snapshot_friend_coins: null,
      snapshot_qualification_event: null,
      rules_snapshot: null,
      referral_code: referrer.referral.active_codes[0] ?? `ET${i}`,
      status,
      referrer: party(referrer),
      referred: party(referred),
      attribution_source: sources[i % sources.length]!,
      attribution_campaign: i % 5 === 0 ? 'diwali-2026' : null,
      flagged,
      flag_reasons: flagged ? (i % 2 ? ['ip_velocity'] : ['referrer_velocity', 'ip_velocity']) : [],
      created_at: created,
      qualified_at: qualified,
      rewarded_at: rewarded,
      rejected_at: status === 'rejected' ? at(i % 28, 20) : null,
      rejection_reason: status === 'rejected' ? 'duplicate_device' : null,
      expired_at: status === 'expired' ? at(Math.max(0, (i % 28) - 2), 0) : null,
      referrer_coins: rewarded ? 100 : 0,
      referred_coins: rewarded ? 50 : 0,
      rewards,
      events: [
        { event_type: 'link_shared', channel: i % 2 ? 'whatsapp' : 'instagram', created_at: created },
        { event_type: 'link_opened', channel: null, created_at: created },
      ],
      reviewed_by_admin_id: status === 'rejected' ? uuid(1, 'a0') : null,
      reviewed_at: status === 'rejected' ? at(i % 28, 20) : null,
    };
  }).sort((a, b) => b.created_at.localeCompare(a.created_at));
}

type Invoice = Schemas['AdminInvoiceDetail'];

const SELLER = {
  legal_name: 'BigNext Technologies Private Limited',
  address: ['12 MG Road', 'Bengaluru 560001'],
  state: { name: 'Karnataka', code: '29' },
  gstin: '29ABCDE1234F1Z5',
};
const STATES = [
  { name: 'Kerala', code: '32' },
  { name: 'Karnataka', code: '29' },
  { name: 'Tamil Nadu', code: '33' },
];
const PACKS = [
  { name: 'Starter pack', coins: 100, bonus: 0, price: 11800 },
  { name: 'Value pack', coins: 500, bonus: 50, price: 47200 },
  { name: 'Mega pack', coins: 1200, bonus: 200, price: 94400 },
];

/** Invoices for some active users. Every 7th has its PDF still generating, every 11th needs review. */
export function seedInvoices(users: UserDetail[]): Invoice[] {
  const buyers = users.filter((u) => u.status === 'active').slice(0, 14);
  const out: Invoice[] = [];
  let n = 0;
  buyers.forEach((u, k) => {
    const count = k % 4 === 0 ? 3 : 1;
    for (let j = 0; j < count; j++) {
      n += 1;
      const pack = PACKS[(k + j) % PACKS.length]!;
      const state = STATES[k % STATES.length]!;
      const offer = (k + j) % 5 === 0 ? Math.round(pack.coins / 10) : 0;
      const review = n % 11 === 0;
      const generating = !review && n % 7 === 0;
      const taxable = Math.round(pack.price / 1.18);
      const tax = pack.price - taxable;
      const intra = state.code === SELLER.state.code;
      const days = k * 2 + j * 9;
      const paid = at(days, 11);
      out.push({
        id: uuid(n, 'c0'),
        invoice_number: review ? null : `EMT/2026-27/${String(n).padStart(6, '0')}`,
        status: review ? 'review_required' : 'issued',
        document_status: review ? null : generating ? 'processing' : 'ready',
        user_id: u.id,
        user_email: u.email,
        user_name: u.name,
        purchase_id: uuid(n, 'd0'),
        issued_at: review ? null : at(days, 12),
        paid_at: paid,
        created_at: paid,
        payment_provider: 'razorpay',
        payment_reference: `pay_${(n * 7919).toString(36).toUpperCase().padStart(8, 'Q')}`,
        currency: 'INR',
        total_credited_coins: pack.coins + pack.bonus + offer,
        taxable_amount: inr(taxable),
        total_tax: inr(tax),
        total_amount: inr(pack.price),
        purchased_coins: pack.coins,
        package_bonus_coins: pack.bonus,
        offer_bonus_coins: offer,
        original_amount: inr(pack.price),
        paid_amount: inr(pack.price),
        seller: SELLER,
        buyer: { registration: 'unregistered', name: u.name, email: u.email, billing_address: [state.name], billing_state: state },
        place_of_supply: state,
        line_items: [{ currency: 'INR', package_description: pack.name, sac: '998439', taxable_value: inr(taxable), paid_amount: inr(pack.price) }],
        tax_components: intra
          ? [
              { name: 'CGST', rate: '9.000000', amount: inr(Math.floor(tax / 2)) },
              { name: 'SGST', rate: '9.000000', amount: inr(tax - Math.floor(tax / 2)) },
            ]
          : [{ name: 'IGST', rate: '18.000000', amount: inr(tax) }],
      });
    }
  });
  return out.sort((a, b) => (b.issued_at ?? b.created_at).localeCompare(a.issued_at ?? a.created_at));
}
