import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { axiosInstance } from '@/services/api';
import { flushQueue, queuedCount } from '@/offline/queue';
import { useOnline } from './useOnline';
import { toast } from '@/store/toasts';

/**
 * Mounts once in the app shell. Replays the IndexedDB mutation queue whenever
 * the app is online and entries are pending (on load and on reconnect), then
 * refreshes all cached data. The count is exposed so the sidebar can show it.
 */
export function useOfflineSync() {
  const online = useOnline();
  const qc = useQueryClient();

  const count = useQuery({
    queryKey: ['offline', 'count'],
    queryFn: queuedCount,
    refetchInterval: 30_000,
  });

  useEffect(() => {
    if (!online) return;
    if ((count.data ?? 0) === 0) return;

    void (async () => {
      const result = await flushQueue(async (mutation) => {
        await axiosInstance.request({ method: mutation.method, url: mutation.path, data: mutation.body });
      });
      qc.invalidateQueries({ queryKey: ['offline'] });
      if (result.replayed > 0 || result.failed > 0) qc.invalidateQueries();
      if (result.replayed > 0) {
        toast.success(`Synced ${result.replayed} offline change${result.replayed === 1 ? '' : 's'}`);
      }
      if (result.failed > 0) {
        toast.error(`${result.failed} offline change${result.failed === 1 ? ' was' : 's were'} rejected by the server and removed from the queue`);
      }
    })();
  }, [online, count.data, qc]);

  return { online, pending: count.data ?? 0 };
}
