import { ColumnDef, flexRender, getCoreRowModel, getSortedRowModel, SortingState, useReactTable } from '@tanstack/react-table';
import { useState } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';

interface Pagination { page: number; pageSize: number; total: number; onPageChange: (p: number) => void }

interface Props<T> {
  columns: ColumnDef<T, any>[];
  data: T[];
  isLoading?: boolean;
  emptyMessage?: string;
  pagination?: Pagination;
  onRowClick?: (row: T) => void;
}

/** Generic sortable table. Pass `pagination` for server-side paging; omit it for small client-side lists. */
export default function DataTable<T>({ columns, data, isLoading, emptyMessage = 'Nothing to show yet.', pagination, onRowClick }: Props<T>) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const table = useReactTable({
    data,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  const pages = pagination ? Math.max(1, Math.ceil(pagination.total / pagination.pageSize)) : 1;

  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-700/50">
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id}>
                {hg.headers.map((h) => (
                  <th key={h.id} className="px-4 py-2 font-medium">
                    {h.column.getCanSort() ? (
                      <button className="inline-flex items-center gap-1" onClick={h.column.getToggleSortingHandler()}>
                        {flexRender(h.column.columnDef.header, h.getContext())}
                        {h.column.getIsSorted() === 'asc' && <ArrowUp size={12} />}
                        {h.column.getIsSorted() === 'desc' && <ArrowDown size={12} />}
                      </button>
                    ) : flexRender(h.column.columnDef.header, h.getContext())}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {isLoading && <tr><td colSpan={columns.length} className="px-4 py-6 text-center text-slate-500">Loading…</td></tr>}
            {!isLoading && data.length === 0 && <tr><td colSpan={columns.length} className="px-4 py-6 text-center text-slate-500">{emptyMessage}</td></tr>}
            {!isLoading && table.getRowModel().rows.map((row) => (
              <tr
                key={row.id}
                onClick={onRowClick ? () => onRowClick(row.original) : undefined}
                className={`border-t border-slate-100 dark:border-slate-700 ${onRowClick ? 'cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-700/40' : ''}`}
              >
                {row.getVisibleCells().map((c) => <td key={c.id} className="px-4 py-2">{flexRender(c.column.columnDef.cell, c.getContext())}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pagination && (
        <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2 text-sm dark:border-slate-700">
          <span className="text-slate-500">{pagination.total} total</span>
          <div className="flex items-center gap-2">
            <button className="rounded border px-2 py-1 disabled:opacity-40 dark:border-slate-600" disabled={pagination.page <= 1} onClick={() => pagination.onPageChange(pagination.page - 1)}>Prev</button>
            <span>Page {pagination.page} of {pages}</span>
            <button className="rounded border px-2 py-1 disabled:opacity-40 dark:border-slate-600" disabled={pagination.page >= pages} onClick={() => pagination.onPageChange(pagination.page + 1)}>Next</button>
          </div>
        </div>
      )}
    </div>
  );
}
