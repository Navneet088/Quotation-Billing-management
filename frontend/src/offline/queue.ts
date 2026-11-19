import { openDB, type IDBPDatabase } from 'idb';

/**
 * IndexedDB-backed queue for mutations made while offline.
 * Entries are plain {method, path, body} records replayed FIFO when the
 * connection returns. FormData bodies are serialized entry-by-entry; entries
 * carrying files cannot be serialized, so they are rejected at enqueue time.
 */
export interface QueuedMutation {
  id?: number;
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  body?: unknown;
  /** Describes the mutation for the sync indicator / toast. */
  label: string;
  createdAt: number;
  attempts: number;
}

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDb(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB('quotewill-offline', 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('mutations')) {
          const store = db.createObjectStore('mutations', { keyPath: 'id', autoIncrement: true });
          store.createIndex('createdAt', 'createdAt');
        }
      },
    });
  }
  return dbPromise;
}

/** True if the body can be persisted (no File/Blob/ArrayBuffer values). */
function isSerializable(body: unknown): boolean {
  if (body == null) return true;
  if (body instanceof FormData) {
    for (const value of body.values()) {
      const v = value as unknown;
      if (v instanceof File || v instanceof Blob) return false;
    }
    return true;
  }
  return true;
}

export async function enqueueMutation(entry: Omit<QueuedMutation, 'id' | 'attempts'>): Promise<boolean> {
  if (!isSerializable(entry.body)) return false;
  const body = entry.body instanceof FormData
    ? Object.fromEntries([...entry.body.entries()].map(([k, v]) => [k, typeof v === 'string' ? v : String(v)]))
    : entry.body;
  const db = await getDb();
  await db.add('mutations', { ...entry, body, attempts: 0 });
  return true;
}

export async function listMutations(): Promise<QueuedMutation[]> {
  try {
    const db = await getDb();
    const all = (await db.getAllFromIndex('mutations', 'createdAt')) as QueuedMutation[];
    return all;
  } catch {
    return [];
  }
}

export async function queuedCount(): Promise<number> {
  try {
    const db = await getDb();
    return await db.count('mutations');
  } catch {
    return 0;
  }
}

async function remove(id: number): Promise<void> {
  const db = await getDb();
  await db.delete('mutations', id);
}

export interface FlushResult {
  replayed: number;
  failed: number;
  remaining: number;
}

/**
 * Replays queued mutations in order. A mutation that reaches the server but is
 * rejected (4xx/5xx) is dropped — the server has spoken and replaying it forever
 * would be wrong. Only true network failures keep their place in the queue.
 */
export async function flushQueue(
  replay: (mutation: QueuedMutation) => Promise<void>,
): Promise<FlushResult> {
  const mutations = await listMutations();
  let replayed = 0;
  let failed = 0;

  for (const mutation of mutations) {
    try {
      await replay(mutation);
      if (mutation.id !== undefined) await remove(mutation.id);
      replayed += 1;
    } catch (err) {
      if (isNetworkError(err)) {
        // Still offline / server unreachable — stop here, keep the queue intact.
        break;
      }
      if (mutation.id !== undefined) await remove(mutation.id);
      failed += 1;
    }
  }

  return { replayed, failed, remaining: await queuedCount() };
}

/** Axios network failures come through without a response. */
export function isNetworkError(err: unknown): boolean {
  const status = (err as { status?: number })?.status ?? (err as { response?: { status?: number } })?.response?.status;
  return status === undefined || status === 0;
}
