import { describe, expect, it } from 'vitest';
import { moderateSchema, toModerationBody } from './ModerateForm';
import { sortReports } from './reportMeta';

const future = () => {
  const d = new Date(Date.now() + 3 * 86_400_000);
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata', dateStyle: 'short', timeStyle: 'short' }).format(d).replace(' ', 'T');
};

describe('moderation form rules', () => {
  it('requires suspended_until for temporary_suspension', () => {
    const r = moderateSchema.safeParse({ action: 'temporary_suspension', reason: 'Abuse', suspended_until: '' });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path).toEqual(['suspended_until']);
  });

  it('rejects a past suspension end', () => {
    const r = moderateSchema.safeParse({ action: 'temporary_suspension', reason: 'Abuse', suspended_until: '2020-01-01T10:00' });
    expect(r.success).toBe(false);
  });

  it('accepts a future end and sends it as ISO with the IST offset', () => {
    const v = { action: 'temporary_suspension' as const, reason: ' Abuse ', suspended_until: future() };
    expect(moderateSchema.safeParse(v).success).toBe(true);
    const body = toModerationBody(v);
    expect(body.suspended_until).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00\+05:30$/);
    expect(body.reason).toBe('Abuse');
  });

  it('never sends suspended_until for other actions', () => {
    for (const action of ['dismiss', 'warning', 'permanent_deactivation', 'close'] as const) {
      const v = { action, reason: 'ok', suspended_until: future() };
      expect(moderateSchema.safeParse(v).success).toBe(true);
      expect(toModerationBody(v).suspended_until).toBeNull();
    }
  });

  it('requires a reason', () => {
    expect(moderateSchema.safeParse({ action: 'warning', reason: '  ' }).success).toBe(false);
  });
});

describe('report ordering', () => {
  it('puts pending child-safety reports first and keeps the rest in order', () => {
    const items = [
      { id: 1, status: 'pending', reason: 'spam' },
      { id: 2, status: 'resolved', reason: 'underage_user' },
      { id: 3, status: 'pending', reason: 'underage_user' },
      { id: 4, status: 'pending', reason: 'fraud' },
    ];
    expect(sortReports(items).map((i) => i.id)).toEqual([3, 1, 2, 4]);
  });
});
