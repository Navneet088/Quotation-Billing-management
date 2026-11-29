import { useEffect, useState } from 'react';
import { API_ORIGIN, getToken } from '@/services/api';

/**
 * Uploads sit behind the API's auth, and an <img src> can't send an Authorization
 * header, so fetch the bytes ourselves and show them through a blob URL.
 */
export default function ProtectedImage({ path, alt, className }: { path: string | null; alt: string; className?: string }) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    if (!path) { setSrc(null); return; }
    let revoked: string | null = null;
    let cancelled = false;
    const token = getToken();
    fetch(`${API_ORIGIN}/uploads/${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
      .then((b) => {
        if (cancelled) return;
        revoked = URL.createObjectURL(b);
        setSrc(revoked);
      })
      .catch(() => !cancelled && setSrc(null));
    return () => {
      cancelled = true;
      if (revoked) URL.revokeObjectURL(revoked);
    };
  }, [path]);

  if (!src) return null;
  return <img src={src} alt={alt} className={className} />;
}
