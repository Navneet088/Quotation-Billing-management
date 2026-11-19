import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Bell, CheckCheck, FileText, IndianRupee, Clock3 } from 'lucide-react';
import { api, ApiList } from '@/services/api';
import { Button } from '@/components/ui/button';
import { Card, EmptyState, Skeleton } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/common';
import { formatDateTime } from '@/lib/utils';
import { toast } from '@/store/toasts';

interface NotificationItem {
  id: string;
  type: string;
  title: string;
  message: string | null;
  refType?: string | null;
  refId?: string | null;
  readAt: string | null;
  createdAt: string;
}

const icons: Record<string, typeof Bell> = {
  QUOTATION_EXPIRY: Clock3,
  PAYMENT_DUE: IndianRupee,
  PENDING_INVOICE: FileText,
  SYSTEM: Bell,
};

export default function NotificationsPage() {
  const qc = useQueryClient();
  const [onlyUnread, setOnlyUnread] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['notifications', onlyUnread],
    queryFn: () => api.get<ApiList<NotificationItem>>(`/notifications?limit=50${onlyUnread ? '&unread=true' : ''}`),
  });

  const markRead = useMutation({
    mutationFn: (id: string) => api.patch(`/notifications/${id}/read`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['notifications'] });
      qc.invalidateQueries({ queryKey: ['notifications', 'unread-count'] });
    },
  });

  const markAll = useMutation({
    mutationFn: () => api.patch('/notifications/read-all'),
    onSuccess: (r) => {
      toast.success(`Marked ${(r as { updated: number }).updated} notifications as read`);
      qc.invalidateQueries({ queryKey: ['notifications'] });
      qc.invalidateQueries({ queryKey: ['notifications', 'unread-count'] });
    },
  });

  const items = data?.items ?? [];

  return (
    <div>
      <PageHeader
        title="Notifications"
        description="Quotation expiry, payment due and pending invoice reminders generated from live records."
        actions={
          <Button variant="outline" disabled={markAll.isPending || (data?.items.every((i) => i.readAt) ?? true)} onClick={() => markAll.mutate()}>
            <CheckCheck size={15} /> Mark all read
          </Button>
        }
      />

      <div className="mb-3 flex items-center gap-2">
        <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
          <input type="checkbox" checked={onlyUnread} onChange={(e) => setOnlyUnread(e.target.checked)} className="h-4 w-4 rounded" />
          Show unread only
        </label>
      </div>

      <Card>
        {isLoading ? (
          <div className="space-y-3 p-4">
            {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-14" />)}
          </div>
        ) : items.length === 0 ? (
          <EmptyState icon={Bell} title={onlyUnread ? 'No unread notifications' : 'No notifications yet'} description="Reminders appear here as quotations approach expiry and invoices fall due." />
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-700">
            {items.map((n) => {
              const Icon = icons[n.type] ?? Bell;
              return (
                <div key={n.id} className={`flex items-start gap-3 px-4 py-3 ${!n.readAt ? 'bg-blue-50/60 dark:bg-blue-900/20' : ''}`}>
                  <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${n.readAt ? 'bg-slate-100 text-slate-400 dark:bg-slate-700' : 'bg-blue-100 text-blue-600 dark:bg-blue-900 dark:text-blue-300'}`}>
                    <Icon size={15} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className={`text-sm ${n.readAt ? 'text-slate-600 dark:text-slate-300' : 'font-medium text-slate-900 dark:text-slate-50'}`}>{n.title}</p>
                    {n.message && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{n.message}</p>}
                    <p className="mt-1 text-[11px] text-slate-400">{formatDateTime(n.createdAt)}</p>
                  </div>
                  {!n.readAt && (
                    <Button size="sm" variant="ghost" onClick={() => markRead.mutate(n.id)}>Mark read</Button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
