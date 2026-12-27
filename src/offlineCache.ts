import type {
  Villa,
  Reservation,
  ElectricityReading,
  CleaningTask,
} from '@/lib/types';

// Cache local (IndexedDB) : copie des données affichées + file d'attente
// des actions faites hors-ligne. Les clés sont préfixées par l'id du gérant
// pour que deux comptes sur un même téléphone ne partagent jamais leurs données.

const DB_NAME = 'sunuvilla-offline';
const DB_VERSION = 1;
const STORE_DATA = 'data';
const STORE_QUEUE = 'queue';

export interface QueuedAction {
  id?: number;
  created_at: number;
  table: 'villas' | 'reservations' | 'electricity_readings' | 'cleaning_tasks';
  op: 'insert' | 'update' | 'delete';
  row: Record<string, unknown>;
  match: Record<string, unknown>;
}

export type CachedTable =
  | 'villas'
  | 'reservations'
  | 'electricity_readings'
  | 'cleaning_tasks';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_DATA)) {
        db.createObjectStore(STORE_DATA, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_QUEUE)) {
        db.createObjectStore(STORE_QUEUE, { keyPath: 'id', autoIncrement: true });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx<T>(
  db: IDBDatabase,
  store: string,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = db.transaction(store, mode);
    const request = fn(t.objectStore(store));
    request.onsuccess = () => resolve(request.result as T);
    request.onerror = () => reject(request.error);
  });
}

export async function cachePut(key: string, value: unknown): Promise<void> {
  const db = await openDb();
  await tx<void>(db, STORE_DATA, 'readwrite', (s) => s.put({ key, value }));
  db.close();
}

export async function cacheGet<T>(key: string): Promise<T | null> {
  const db = await openDb();
  const result = await tx<{ key: string; value: unknown } | undefined>(
    db,
    STORE_DATA,
    'readonly',
    (s) => s.get(key),
  );
  db.close();
  return result ? (result.value as T) : null;
}

export async function queueAdd(action: Omit<QueuedAction, 'id' | 'created_at'>): Promise<void> {
  const db = await openDb();
  await tx<void>(db, STORE_QUEUE, 'readwrite', (s) =>
    s.add({ ...action, created_at: Date.now() }),
  );
  db.close();
}

export async function queueAll(): Promise<QueuedAction[]> {
  const db = await openDb();
  const result = await tx<QueuedAction[]>(
    db,
    STORE_QUEUE,
    'readonly',
    (s) => s.getAll(),
  );
  db.close();
  return result ?? [];
}

export async function queueRemove(id: number): Promise<void> {
  const db = await openDb();
  await tx<void>(db, STORE_QUEUE, 'readwrite', (s) => s.delete(id));
  db.close();
}

export async function queueCount(): Promise<number> {
  const db = await openDb();
  const result = await tx<number>(db, STORE_QUEUE, 'readonly', (s) => s.count());
  db.close();
  return result ?? 0;
}

// Applique une action de la file : renvoie le message d'erreur éventuel
async function applyAction(action: QueuedAction, userId: string): Promise<string | null> {
  const client = (await import('./supabase')).supabase;

  if (action.table === 'reservations') {
    // Photos d'identité hors-ligne : jamais mises en file (fichiers lourds) —
    // elles ne sont disponibles qu'en ligne.
    const { id_card_front, id_card_back, ...rest } = action.row as Record<string, unknown> & {
      id_card_front?: string | null;
      id_card_back?: string | null;
    };
    void id_card_front;
    void id_card_back;
    action.row = rest;
  }

  const query = client.from(action.table);
  if (action.op === 'delete') {
    let q = query.delete();
    for (const [k, v] of Object.entries(action.match)) q = q.eq(k, v);
    const { error } = await q;
    return error?.message ?? null;
  }

  let q =
    action.op === 'insert'
      ? query.insert({ ...action.row, user_id: userId })
      : query.update(action.row);
  if (action.op === 'update') {
    for (const [k, v] of Object.entries(action.match)) q = q.eq(k, v);
  }
  const { error } = await q;
  return error?.message ?? null;
}

export async function syncQueue(
  userId: string,
): Promise<{ sent: number; failed: number }> {
  const actions = await queueAll();
  actions.sort((a, b) => a.created_at - b.created_at);
  let sent = 0;
  let failed = 0;
  for (const action of actions) {
    if (action.id === undefined) continue;
    const err = await applyAction(action, userId);
    if (err) {
      failed += 1;
      // Erreur définitive (policy, validation) : on retire l'action pour ne pas
      // bloquer la file indéfiniment. Les erreurs réseau sont retrayées plus tard.
      if (!/fetch|network|Failed to fetch/i.test(err)) {
        await queueRemove(action.id);
      }
      continue;
    }
    await queueRemove(action.id);
    sent += 1;
  }
  return { sent, failed };
}

export type { Villa, Reservation, ElectricityReading, CleaningTask };
