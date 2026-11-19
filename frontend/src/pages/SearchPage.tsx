import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Search, Loader2, CornerDownLeft } from 'lucide-react';
import { api } from '@/services/api';
import { PageHeader } from '@/components/ui/common';
import { formatMoney, formatDate } from '@/lib/utils';

interface SearchResponse {
  query: string;
  total: number;
  groups: {
    key: string;
    label: string;
    href: string;
    results: { id: string; title: string; subtitle?: string; meta?: number; href: string }[];
  }[];
}

function useDebounced<T>(value: T, delayMs = 250): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(t);
  }, [value, delayMs]);
  return debounced;
}

export default function SearchPage() {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const debounced = useDebounced(query);
  const inputRef = useRef<HTMLInputElement>(null);

  // Autofocus the field when the page opens.
  useEffect(() => inputRef.current?.focus(), []);

  const { data, isFetching } = useQuery({
    queryKey: ['search', debounced],
    queryFn: () => api.get<SearchResponse>(`/search?q=${encodeURIComponent(debounced)}`),
    enabled: debounced.trim().length > 0,
    placeholderData: (prev) => prev,
  });

  // Keyboard navigation: ArrowUp/Down to move, Enter to open, Escape to clear.
  const [activeIndex, setActiveIndex] = useState(0);
  const flat = (data?.groups ?? []).flatMap((g) => g.results);
  useEffect(() => setActiveIndex(0), [debounced, data?.total]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => Math.min(flat.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter' && flat[activeIndex]) {
      navigate(flat[activeIndex].href);
    } else if (e.key === 'Escape') {
      setQuery('');
    }
  };

  let resultCursor = -1;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Global Search"
        description="Customers, suppliers, products, quotations, invoices, receipts and purchase orders — all in one place."
      />

      <div className="relative mb-5">
        <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Search by name, number, mobile, email, GSTIN, SKU…"
          className="w-full rounded-lg border border-slate-300 bg-white py-3 pl-11 pr-20 text-sm shadow-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:focus:ring-blue-900"
        />
        <span className="absolute right-3.5 top-1/2 flex -translate-y-1/2 items-center gap-2 text-xs text-slate-400">
          {isFetching && <Loader2 size={14} className="animate-spin" />}
          {flat.length > 0 && <span className="hidden items-center gap-0.5 sm:flex"><CornerDownLeft size={12} /> open</span>}
        </span>
      </div>

      {debounced.trim() && (!data || data.total === 0) && !isFetching ? (
        <div className="rounded-lg border border-slate-200 bg-white py-16 text-center dark:border-slate-700 dark:bg-slate-800">
          <p className="text-sm font-medium text-slate-600 dark:text-slate-300">No results for “{debounced}”</p>
          <p className="mt-1 text-xs text-slate-400">Try a shorter term or search by document number.</p>
        </div>
      ) : null}

      {data && data.total > 0 && (
        <div className="space-y-4">
          <p className="text-xs text-slate-400">{data.total} result{data.total === 1 ? '' : 's'} for “{data.query}”</p>
          {data.groups.map((group) => (
            <div key={group.key} className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
              <h3 className="border-b border-slate-100 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:border-slate-700">
                {group.label}
              </h3>
              <ul>
                {group.results.map((r) => {
                  resultCursor += 1;
                  const idx = resultCursor;
                  return (
                    <li key={r.id}>
                      <button
                        type="button"
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => navigate(r.href)}
                        className={`flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors ${
                          activeIndex === idx ? 'bg-blue-50 dark:bg-blue-900/30' : 'hover:bg-slate-50 dark:hover:bg-slate-700/50'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-slate-800 dark:text-slate-100">{r.title}</p>
                          {r.subtitle && <p className="truncate text-xs text-slate-400">{r.subtitle}</p>}
                        </div>
                        {typeof r.meta === 'number' && (
                          <span className="shrink-0 text-sm font-medium text-slate-600 dark:text-slate-300">{formatMoney(r.meta)}</span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
