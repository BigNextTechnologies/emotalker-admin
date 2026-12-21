import { ClipboardList, Flag, Gift, LayoutDashboard, ShieldCheck, UserPlus, Users, Wallet, type LucideIcon } from 'lucide-react';
import type { Permission } from '@/auth/permissions';
import { features } from '@/config/features';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Any one of these grants access. */
  anyOf: Permission[];
  hidden?: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  { to: '/users', label: 'Users', icon: Users, anyOf: ['users.read'] },
  { to: '/reports', label: 'Reports', icon: Flag, anyOf: ['reports.view'], hidden: !features.reports },
  { to: '/offers', label: 'Offers', icon: Gift, anyOf: ['offers.read', 'offers.manage'] },
  { to: '/payouts', label: 'Host payouts', icon: Wallet, anyOf: ['payouts.read'] },
  { to: '/referrals', label: 'Referrals', icon: UserPlus, anyOf: ['referrals.read'] },
  { to: '/admins', label: 'Admins', icon: ShieldCheck, anyOf: ['admins.read'] },
  { to: '/audit-logs', label: 'Audit logs', icon: ClipboardList, anyOf: ['audit_logs.read'] },
];

export const OVERVIEW: NavItem = { to: '/', label: 'Overview', icon: LayoutDashboard, anyOf: [] };

export function visibleNav(can: (p: Permission) => boolean): NavItem[] {
  return NAV_ITEMS.filter((i) => !i.hidden && i.anyOf.some(can));
}
