const STYLES: Record<string, string> = {
  green: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300',
  red: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300',
  amber: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
  blue: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300',
  gray: 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200',
};

/** Status → colour for every document type in the app. */
const COLOR: Record<string, keyof typeof STYLES> = {
  DRAFT: 'gray', SENT: 'blue', ACCEPTED: 'green', REJECTED: 'red', EXPIRED: 'amber', CONVERTED: 'blue',
  UNPAID: 'amber', PARTIALLY_PAID: 'blue', PAID: 'green', OVERDUE: 'red', CANCELLED: 'gray',
  OPEN: 'blue', CLOSED: 'green',
};

export default function StatusBadge({ status }: { status: string }) {
  const label = status.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
  return (
    <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${STYLES[COLOR[status] ?? 'gray']}`}>
      {label}
    </span>
  );
}
