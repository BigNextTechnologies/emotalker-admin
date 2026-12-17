import type { ReactNode } from 'react';
import {
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type Row,
  type RowData,
} from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { EmptyState, ErrorState, TableSkeleton } from './States';

declare module '@tanstack/react-table' {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData extends RowData, TValue> {
    /** Label used on phone cards. Defaults to the header string. */
    label?: string;
    /** Server-side sort key; makes the header a sort button. */
    sortKey?: string;
    className?: string;
    /** Hide on phone cards. */
    hideOnMobile?: boolean;
    /** Shown as the card title on phones. */
    primary?: boolean;
  }
}

export interface SortState {
  key: string;
  order: 'asc' | 'desc';
}

interface DataTableProps<T> {
  columns: ColumnDef<T, unknown>[];
  data: T[] | undefined;
  isLoading?: boolean;
  error?: unknown;
  onRetry?: () => void;
  getRowId: (row: T) => string;
  onRowClick?: (row: T) => void;
  rowLabel?: (row: T) => string;
  empty?: ReactNode;
  sort?: SortState;
  onSort?: (key: string) => void;
  renderExpanded?: (row: T) => ReactNode;
  isExpanded?: (row: T) => boolean;
  caption: string;
}

/** Table on wide screens, stacked cards under 640px. Sorting/pagination are server-driven. */
export function DataTable<T>({
  columns,
  data,
  isLoading,
  error,
  onRetry,
  getRowId,
  onRowClick,
  rowLabel,
  empty,
  sort,
  onSort,
  renderExpanded,
  isExpanded,
  caption,
}: DataTableProps<T>) {
  const table = useReactTable({
    data: data ?? [],
    columns,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (row) => getRowId(row),
    manualPagination: true,
    manualSorting: true,
  });

  if (isLoading) return <TableSkeleton cols={Math.min(columns.length, 6)} />;
  if (error) return <ErrorState error={error} onRetry={onRetry} />;
  if (!data || data.length === 0) return <>{empty ?? <EmptyState />}</>;

  const rowProps = (row: Row<T>) =>
    onRowClick
      ? {
          role: 'link' as const,
          tabIndex: 0,
          'aria-label': rowLabel?.(row.original),
          onClick: () => onRowClick(row.original),
          onKeyDown: (e: React.KeyboardEvent) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onRowClick(row.original);
            }
          },
          className: 'cursor-pointer hover:bg-cream/[.04]',
        }
      : {};

  return (
    <>
      <div className="hidden overflow-x-auto sm:block scrollbar-thin">
        <table className="w-full border-collapse text-sm tabular">
          <caption className="sr-only">{caption}</caption>
          <thead>
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id} className="border-b border-line">
                {hg.headers.map((header) => {
                  const meta = header.column.columnDef.meta;
                  const sortKey = meta?.sortKey;
                  const active = sortKey && sort?.key === sortKey;
                  const content = flexRender(header.column.columnDef.header, header.getContext());
                  return (
                    <th
                      key={header.id}
                      scope="col"
                      aria-sort={active ? (sort?.order === 'asc' ? 'ascending' : 'descending') : undefined}
                      className={cn('whitespace-nowrap px-4 py-3 text-left text-xs font-bold uppercase tracking-wide text-mute', meta?.className)}
                    >
                      {sortKey && onSort ? (
                        <button type="button" onClick={() => onSort(sortKey)} className="inline-flex items-center gap-1 uppercase hover:text-cream">
                          {content}
                          {active ? (
                            sort?.order === 'asc' ? <ArrowUp className="size-3.5" /> : <ArrowDown className="size-3.5" />
                          ) : (
                            <ArrowUpDown className="size-3.5 opacity-60" />
                          )}
                        </button>
                      ) : (
                        content
                      )}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.map((row) => (
              <FragmentRow key={row.id}>
                <tr {...rowProps(row)} className={cn('border-b border-line/70 last:border-0', rowProps(row).className)}>
                  {row.getVisibleCells().map((cell) => (
                    <td key={cell.id} className={cn('px-4 py-3 align-middle', cell.column.columnDef.meta?.className)}>
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  ))}
                </tr>
                {renderExpanded && isExpanded?.(row.original) && (
                  <tr className="border-b border-line/70 bg-night/40">
                    <td colSpan={row.getVisibleCells().length} className="px-4 py-4">
                      {renderExpanded(row.original)}
                    </td>
                  </tr>
                )}
              </FragmentRow>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="divide-y divide-line sm:hidden" aria-label={caption}>
        {table.getRowModel().rows.map((row) => {
          const cells = row.getVisibleCells();
          const primary = cells.find((c) => c.column.columnDef.meta?.primary);
          const rest = cells.filter((c) => c !== primary && !c.column.columnDef.meta?.hideOnMobile);
          const props = rowProps(row);
          return (
            <li key={row.id} {...props} className={cn('space-y-2 px-4 py-4', props.className)}>
              {primary && <div className="font-bold">{flexRender(primary.column.columnDef.cell, primary.getContext())}</div>}
              <dl className="grid grid-cols-[auto,1fr] gap-x-4 gap-y-1.5 text-sm">
                {rest.map((cell) => {
                  const meta = cell.column.columnDef.meta;
                  const header = cell.column.columnDef.header;
                  const label = meta?.label ?? (typeof header === 'string' ? header : '');
                  return (
                    <div key={cell.id} className="contents">
                      <dt className="text-xs font-bold uppercase tracking-wide text-mute">{label}</dt>
                      <dd className="min-w-0 break-words text-right tabular">{flexRender(cell.column.columnDef.cell, cell.getContext())}</dd>
                    </div>
                  );
                })}
              </dl>
              {renderExpanded && isExpanded?.(row.original) && <div className="pt-2">{renderExpanded(row.original)}</div>}
            </li>
          );
        })}
      </ul>
    </>
  );
}

/**
 * Calls a header/cell renderer as a plain function. TanStack's flexRender mounts it as a
 * component instead, so columns created inside a page component (new functions each render)
 * would remount every cell on every render, dropping clicks and keyboard focus.
 * Cell renderers must therefore not call hooks directly.
 */
function flexRender<C>(renderer: unknown, context: C): ReactNode {
  return typeof renderer === 'function' ? (renderer as (c: C) => ReactNode)(context) : (renderer as ReactNode);
}

function FragmentRow({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
