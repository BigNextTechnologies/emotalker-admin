import { cn } from '@/lib/utils';

type Json = Record<string, unknown> | null | undefined;

function show(v: unknown): string {
  if (v === undefined) return '—';
  return JSON.stringify(v, null, 2) ?? 'null';
}

/** Before/after side by side; keys whose value changed are highlighted lilac. */
export function JsonDiff({ before, after }: { before: Json; after: Json }) {
  const keys = Array.from(new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])).sort();
  if (keys.length === 0) return <p className="text-sm text-soft">No before/after data recorded for this action.</p>;
  return (
    <div className="overflow-x-auto scrollbar-thin">
      <table className="w-full text-left text-xs">
        <caption className="sr-only">Changes</caption>
        <thead>
          <tr className="text-mute">
            <th scope="col" className="py-1.5 pr-4 font-bold uppercase tracking-wide">
              Field
            </th>
            <th scope="col" className="py-1.5 pr-4 font-bold uppercase tracking-wide">
              Before
            </th>
            <th scope="col" className="py-1.5 font-bold uppercase tracking-wide">
              After
            </th>
          </tr>
        </thead>
        <tbody className="font-mono">
          {keys.map((k) => {
            const b = before?.[k];
            const a = after?.[k];
            const changed = before != null && after != null && JSON.stringify(b) !== JSON.stringify(a);
            return (
              <tr key={k} className={cn('border-t border-line/60 align-top', changed && 'bg-lilac/[.12]')}>
                <th scope="row" className={cn('py-1.5 pr-4 font-bold', changed ? 'text-[#CDBDFF]' : 'text-soft')}>
                  {k}
                  {changed && <span className="sr-only"> (changed)</span>}
                </th>
                <td className="whitespace-pre-wrap break-all py-1.5 pr-4 text-soft">{before ? show(b) : '—'}</td>
                <td className="whitespace-pre-wrap break-all py-1.5 text-cream">{after ? show(a) : '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
