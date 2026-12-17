import { useEffect } from 'react';
import { roleLabel } from '@/auth/permissions';
import { useAuth } from '@/auth/AuthProvider';
import { usePageTitleSetter } from '@/components/layout/pageTitle';

export function NoPagesYet() {
  const { me } = useAuth();
  const setTitle = usePageTitleSetter();
  useEffect(() => setTitle('Welcome'), [setTitle]);
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-20 text-center">
      <img src="/brand/emotalker-mark.svg" alt="" className="size-16" />
      <h1 className="font-display text-2xl font-extrabold">Your role has no pages yet</h1>
      <p className="text-soft">
        You're signed in as <strong className="text-cream">{roleLabel(me?.role)}</strong>, which can't open any section of the panel today. Ask a
        super admin.
      </p>
    </div>
  );
}
