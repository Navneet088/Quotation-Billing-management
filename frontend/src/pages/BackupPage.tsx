import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Upload, History, Loader2, DatabaseBackup, AlertTriangle } from 'lucide-react';
import { api, ApiError } from '@/services/api';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/common';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Table, THead, TBody, TR, TH, TD } from '@/components/ui/table';
import { formatDateTime } from '@/lib/utils';
import { toast } from '@/store/toasts';

interface BackupHistoryRow {
  id: string;
  fileName: string;
  sizeBytes: number;
  kind: string;
  status: string;
  error: string | null;
  createdAt: string;
}

export default function BackupPage() {
  const qc = useQueryClient();
  const [confirmRestore, setConfirmRestore] = useState<File | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const { data: history, isLoading } = useQuery({
    queryKey: ['backup', 'history'],
    queryFn: () => api.get<BackupHistoryRow[]>('/backup/history'),
  });

  const startRestore = () => {
    const file = fileRef.current?.files?.[0];
    if (!file) {
      toast.error('Choose a backup file first');
      return;
    }
    setConfirmRestore(file);
  };

  const restore = useMutation({
    mutationFn: async (file: File) => {
      const text = await file.text();
      let payload: unknown;
      try {
        payload = JSON.parse(text);
      } catch {
        throw new ApiError(400, 'The selected file is not valid JSON');
      }
      return api.post<{ restored: boolean; counts: Record<string, number> }>('/backup/restore', payload);
    },
    onSuccess: (r) => {
      toast.success('Database restored', `${Object.values(r.counts).reduce((a, b) => a + b, 0)} records were reloaded.`);
      setConfirmRestore(null);
      if (fileRef.current) fileRef.current.value = '';
      qc.invalidateQueries(); // every cached list may have changed
    },
    onError: (e) => {
      toast.error('Restore failed', (e as ApiError).message);
      setConfirmRestore(null);
    },
  });

  const formatSize = (bytes: number) => (bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader title="Backup & Restore" description="Download a full JSON snapshot of your data, or restore one." />

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-800">
          <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
            <Download size={16} className="text-blue-600" /> Download backup
          </div>
          <p className="mb-3 text-xs text-slate-500">
            Exports every customer, product, document, receipt, note, expense and your settings as a single JSON file.
          </p>
          <a href={api.downloadUrl('/backup/export')} download>
            <Button><Download size={15} /> Download backup</Button>
          </a>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-800">
          <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
            <Upload size={16} className="text-amber-600" /> Restore from backup
          </div>
          <p className="mb-3 text-xs text-slate-500">
            <span className="font-medium text-amber-600">Replaces all current data</span> with the contents of the selected backup file.
          </p>
          <div className="flex items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="block w-full text-xs text-slate-500 file:mr-3 file:rounded file:border-0 file:bg-amber-50 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-amber-700 dark:file:bg-amber-900/40 dark:file:text-amber-300"
            />
            <Button variant="outline" onClick={startRestore}><Upload size={15} /> Restore</Button>
          </div>
        </div>
      </div>

      <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-200">
        <div className="flex items-center gap-1.5 font-semibold"><AlertTriangle size={13} /> Before restoring</div>
        <p className="mt-1">
          Restoring overwrites customers, products, quotations, invoices, receipts, notes, expenses, sequences and settings in one
          transaction. The audit trail is kept. Download a fresh backup first so you can roll back.
        </p>
      </div>

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
        <h3 className="flex items-center gap-2 border-b border-slate-100 px-4 py-3 text-sm font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200">
          <History size={15} /> Recent backups
        </h3>
        {isLoading ? (
          <div className="flex items-center justify-center py-12 text-slate-400"><Loader2 className="animate-spin" /></div>
        ) : !history || history.length === 0 ? (
          <div className="flex flex-col items-center py-12 text-slate-400">
            <DatabaseBackup size={28} className="mb-2" />
            <p className="text-sm">No backups recorded yet — download one to get started.</p>
          </div>
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>File</TH>
                <TH>Kind</TH>
                <TH>Size</TH>
                <TH>Status</TH>
                <TH>When</TH>
              </TR>
            </THead>
            <TBody>
              {history.map((h) => (
                <TR key={h.id}>
                  <TD className="text-sm font-medium">{h.fileName}</TD>
                  <TD className="text-xs text-slate-500">{h.kind}</TD>
                  <TD className="text-xs text-slate-500">{formatSize(h.sizeBytes)}</TD>
                  <TD>
                    <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${h.status === 'SUCCESS' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300' : 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300'}`}>
                      {h.status}
                    </span>
                  </TD>
                  <TD className="text-xs text-slate-500">{formatDateTime(h.createdAt)}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </div>

      <ConfirmDialog
        open={!!confirmRestore}
        title="Restore this backup?"
        message={`${confirmRestore?.name ?? 'The selected file'} will REPLACE all current data. This cannot be undone once the import completes.`}
        confirmLabel="Replace all data"
        destructive
        loading={restore.isPending}
        onConfirm={() => confirmRestore && restore.mutate(confirmRestore)}
        onCancel={() => setConfirmRestore(null)}
      />
    </div>
  );
}
