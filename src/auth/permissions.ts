/**
 * Role → permission map.
 *
 * KEEP IN SYNC WITH BACKEND: app/core/admin_Permissions.py (ROLE_PERMISSIONS).
 * /auth/me returns only `role`, so the panel mirrors the map to decide what to show.
 * The server's 403 is still the source of truth. BACKEND_GAPS.md #4 proposes returning
 * `permissions` from /auth/me so this file can go away.
 */

export const ROLES = ['super_admin', 'admin', 'support', 'finance'] as const;
export type Role = (typeof ROLES)[number];

/** Permissions the backend checks with require_permission(...). */
export const BACKEND_PERMISSIONS = [
  'admins.read',
  'admins.create',
  'admins.update',
  'admins.reset_password',
  'audit_logs.read',
  'users.read',
  'users.block',
  'users.update',
  'users.delete',
  'wallets.read',
  'wallets.adjust',
  'offers.read',
  'offers.manage',
  'kyc_documents.read',
  'payouts.read',
  'payouts.manage',
  'referrals.read',
  'referrals.manage',
  'marketing.read',
  'marketing.manage',
  'invoices.read',
  'call_logs.read',
  'notifications.read',
  'notifications.send',
  'popups.read',
  'popups.write',
  'app_updates.read',
  'app_updates.write',
] as const;

/**
 * Panel-only grants for sections the backend does not guard with a permission yet.
 * They only decide what the UI shows; the server still decides what succeeds.
 * - reports.view: Reports moderation, behind the `reports` flag. Mirrors the role suggestion in
 *   BACKEND_GAPS.md #2/#3 until the backend adds reports.read / reports.moderate.
 */
export const UI_PERMISSIONS = ['reports.view'] as const;

export type Permission = (typeof BACKEND_PERMISSIONS)[number] | (typeof UI_PERMISSIONS)[number];

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  super_admin: [
    'admins.read',
    'admins.create',
    'admins.update',
    'admins.reset_password',
    'audit_logs.read',
    'users.read',
    'users.block',
    'wallets.read',
    'wallets.adjust',
    'users.update',
    'users.delete',
    'offers.read',
    'offers.manage',
    'kyc_documents.read',
    'payouts.read',
    'payouts.manage',
    'referrals.read',
    'referrals.manage',
    'marketing.read',
    'marketing.manage',
    'invoices.read',
    'call_logs.read',
    'notifications.read',
    'notifications.send',
    'popups.read',
    'popups.write',
    'app_updates.read',
    'app_updates.write',
  ],
  admin: [],
  support: ['users.block', 'call_logs.read'],
  finance: ['wallets.adjust', 'offers.read', 'payouts.read', 'payouts.manage', 'referrals.read', 'marketing.read', 'invoices.read'],
};

const UI_GRANTS: Record<Role, readonly Permission[]> = {
  super_admin: ['reports.view'],
  admin: [],
  support: ['reports.view'],
  finance: [],
};

export function isRole(value: string | null | undefined): value is Role {
  return (ROLES as readonly string[]).includes(value ?? '');
}

export function permissionsFor(role: string | null | undefined): Permission[] {
  if (!isRole(role)) return [];
  return [...ROLE_PERMISSIONS[role], ...UI_GRANTS[role]];
}

export function hasPermission(role: string | null | undefined, permission: Permission): boolean {
  return permissionsFor(role).includes(permission);
}

export const ROLE_LABELS: Record<Role, string> = {
  super_admin: 'Super admin',
  admin: 'Admin',
  support: 'Support',
  finance: 'Finance',
};

export function roleLabel(role: string | null | undefined): string {
  return isRole(role) ? ROLE_LABELS[role] : role || 'Unknown role';
}

/** Plain-words description for the My account page. */
export const PERMISSION_DESCRIPTIONS: Record<Permission, string> = {
  'admins.read': 'See the list of admin accounts',
  'admins.create': 'Create admin accounts',
  'admins.update': 'Change admin roles and switch accounts on or off',
  'admins.reset_password': "Reset another admin's password",
  'audit_logs.read': 'Read the audit log of admin actions',
  'users.read': 'Search app users and open their profiles, calls and transactions',
  'users.block': 'Block and unblock app users',
  'users.update': "Edit an app user's name, language and active status",
  'users.delete': 'Delete and anonymise app users',
  'wallets.read': 'See wallet balances (no dedicated page yet)',
  'wallets.adjust': 'Adjust wallet balances (no endpoint yet)',
  'offers.read': 'See offer analytics, settings, rules, campaigns and user offers',
  'offers.manage': 'Change offer settings, rules and campaigns, and generate offers',
  'kyc_documents.read': "See a host's KYC verification details and view their PAN card",
  'payouts.read': 'See host earnings and payout requests',
  'payouts.manage': 'Approve (sends money) or reject host payout requests, and re-check transfers',
  'referrals.read': 'See referrals, rewards, the referral funnel and program settings, and export referrals',
  'referrals.manage': 'Approve (credits coins) or reject held referrals, and change referral program settings',
  'marketing.read': 'See marketing campaigns, their links, QR codes, results and expenses, and export campaign sign-ups',
  'marketing.manage': 'Create, change, activate, pause and archive marketing campaigns (their rewards credit coins), and record expenses',
  'invoices.read': "See customers' coin-purchase invoices and download their PDFs (downloads are audited)",
  'call_logs.read': "Read the step-by-step logs both phones recorded during a call, including permission status and connection errors",
  'notifications.read': 'See the push notifications sent from the panel and how many phones got them',
  'notifications.send': 'Send push notifications to app users (everyone, hosts, callers or one user)',
  'popups.read': 'See the offers and alerts the app shows when it opens, and how many users saw and tapped them',
  'popups.write': 'Create, change, turn off and delete the popups the app shows when it opens',
  'app_updates.read': 'See the app update settings for Android and iOS',
  'app_updates.write': 'Change when the app asks or requires users to update, per platform',
  'reports.view': 'See report moderation (needs a backend update)',
};
