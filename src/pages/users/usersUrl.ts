import { bool, date, int, oneOf, oneOfDefault, str } from '@/lib/urlState';
import { PAGE_SIZES } from '@/components/common/Pagination';
import { LANGUAGES } from '@/lib/language';

export const USER_STATUSES = ['active', 'inactive', 'blocked', 'deleted'] as const;
export const USER_SORTS = ['created_at', 'name', 'email'] as const;

/** Users list filters, all kept in the URL. Defined once so the setter stays stable. */
export const usersUrlSchema = {
  page: int(1, { min: 1 }),
  limit: int(20, { allowed: PAGE_SIZES }),
  search: str,
  status: oneOf(USER_STATUSES),
  signup_from: date,
  signup_to: date,
  language: oneOf(LANGUAGES.map((l) => l.code)),
  has_wallet_balance: bool,
  sort_by: oneOfDefault(USER_SORTS, 'created_at'),
  sort_order: oneOfDefault(['asc', 'desc'] as const, 'desc'),
};
