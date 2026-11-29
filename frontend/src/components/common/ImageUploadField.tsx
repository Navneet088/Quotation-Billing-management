import { useRef, useState } from 'react';
import { ImagePlus, Trash2 } from 'lucide-react';
import ProtectedImage from '@/components/common/ProtectedImage';
import ConfirmationModal from '@/components/common/ConfirmationModal';
import { useRemoveCompanyImage, useUploadCompanyImage } from '@/hooks/useCompany';
import { toast } from '@/store/toast';

interface Props {
  kind: 'logo' | 'signature';
  label: string;
  path: string | null;
  disabled: boolean; // profile must exist before images can be attached
}

export default function ImageUploadField({ kind, label, path, disabled }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const upload = useUploadCompanyImage(kind);
  const remove = useRemoveCompanyImage(kind);

  const onPick = (file?: File) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) return toast.error('Image must be 5 MB or smaller');
    upload.mutate(file, {
      onSuccess: () => toast.success(`${label} updated`),
      onError: (e) => toast.error((e as Error).message),
    });
    if (input.current) input.current.value = '';
  };

  return (
    <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-700">
      <div className="mb-2 text-sm font-medium">{label}</div>
      <div className="flex h-24 items-center justify-center rounded bg-slate-50 dark:bg-slate-700/40">
        {path ? <ProtectedImage path={path} alt={label} className="max-h-24 max-w-full object-contain" /> : <span className="text-xs text-slate-400">No image</span>}
      </div>
      <div className="mt-3 flex gap-2">
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => onPick(e.target.files?.[0])} />
        <button type="button" disabled={disabled || upload.isPending} onClick={() => input.current?.click()} className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-3 py-1.5 text-sm disabled:opacity-50 dark:border-slate-600">
          <ImagePlus size={14} /> {upload.isPending ? 'Uploading…' : path ? 'Replace' : 'Upload'}
        </button>
        {path && (
          <button type="button" onClick={() => setConfirmRemove(true)} className="inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-sm text-red-600">
            <Trash2 size={14} /> Remove
          </button>
        )}
      </div>
      {disabled && <p className="mt-2 text-xs text-slate-500">Save the company details first, then add images.</p>}
      <ConfirmationModal
        open={confirmRemove}
        title={`Remove ${label.toLowerCase()}?`}
        message="The image will be deleted. Documents you create later won't include it."
        confirmLabel="Remove"
        destructive
        busy={remove.isPending}
        onCancel={() => setConfirmRemove(false)}
        onConfirm={() =>
          remove.mutate(undefined, {
            onSuccess: () => { setConfirmRemove(false); toast.success(`${label} removed`); },
            onError: (e) => toast.error((e as Error).message),
          })
        }
      />
    </div>
  );
}
