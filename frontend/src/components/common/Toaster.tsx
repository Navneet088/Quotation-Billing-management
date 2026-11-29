import { useToasts } from '@/store/toast';
import { X } from 'lucide-react';

export default function Toaster() {
  const { toasts, dismiss } = useToasts();
  return (
    <div className="no-print fixed bottom-4 right-4 z-50 space-y-2" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`flex items-center gap-3 rounded-md px-4 py-2 text-sm text-white shadow-lg ${t.kind === 'success' ? 'bg-emerald-600' : 'bg-red-600'}`}
        >
          <span>{t.message}</span>
          <button aria-label="Dismiss" onClick={() => dismiss(t.id)}><X size={14} /></button>
        </div>
      ))}
    </div>
  );
}
