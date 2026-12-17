import { ServerCog } from 'lucide-react';

export function ReportsBackendGap() {
  return (
    <div role="status" className="flex flex-col items-center gap-3 px-6 py-14 text-center">
      <span className="inline-flex size-12 items-center justify-center rounded-full bg-lilac/[.12] text-lilac"><ServerCog className="size-5" aria-hidden /></span>
      <p className="font-display text-lg font-bold">Reports moderation needs a backend update</p>
      <p className="max-w-md text-sm text-soft">
        The reports API still expects an app-user admin token, not an admin-panel sign-in. Once it switches to admin-panel permissions this page will work as is.
      </p>
    </div>
  );
}
