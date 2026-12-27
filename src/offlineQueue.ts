import { supabase } from './supabase';
import {
  cachePut,
  cacheGet,
  queueAdd,
  queueCount,
  syncQueue,
  type QueuedAction,
  type CachedTable,
} from './offlineCache';

export type ConnectionState = 'online' | 'offline' | 'syncing';

type Listener = (state: ConnectionState, pending: number) => void;

let state: ConnectionState = navigator.onLine ? 'online' : 'offline';
let pendingCount = 0;
const listeners = new Set<Listener>();

export function getConnectionState(): ConnectionState {
  return state;
}

export function getPendingCount(): number {
  return pendingCount;
}

export function subscribeConnection(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emit() {
  for (const l of listeners) l(state, pendingCount);
}

function setState(next: ConnectionState) {
  if (state !== next) {
    state = next;
    emit();
  }
}

async function refreshPending() {
  try {
    pendingCount = await queueCount();
  } catch {
    pendingCount = 0;
  }
  emit();
}

// ---- Opérations en ligne ou en file ------------------------------------

export type OpTable = CachedTable;

interface OpOptions {
  table: OpTable;
  op: 'insert' | 'update' | 'delete';
  row?: Record<string, unknown>;
  match?: Record<string, unknown>;
}

// Tente l'écriture réseau immédiatement. En cas d'échec réseau, met l'action
// en file d'attente locale : elle sera rejouée à la reconnexion.
export async function executeOp({ table, op, row, match }: OpOptions): Promise<{ ok: boolean; queued: boolean }> {
  const online = navigator.onLine;
  if (online) {
    try {
      const err = await runRemote({ table, op, row, match });
      if (!err) return { ok: true, queued: false };
      // Erreur métier (policy/validation) : on n'est pas hors-ligne, on signale
      return { ok: false, queued: false };
    } catch {
      // échec réseau → file d'attente
    }
  }
  await queueAdd({ table, op, row: row ?? {}, match: match ?? {} });
  await refreshPending();
  return { ok: true, queued: true };
}

async function runRemote({ table, op, row, match }: OpOptions): Promise<string | null> {
  const { data: sess } = await supabase.auth.getSession();
  const userId = sess.session?.user.id;
  if (!userId) return 'no-session';

  const query = supabase.from(table);
  if (op === 'delete') {
    let q = query.delete();
    for (const [k, v] of Object.entries(match ?? {})) q = q.eq(k, v);
    const { error } = await q;
    return error?.message ?? null;
  }
  let q = op === 'insert' ? query.insert({ ...(row ?? {}), user_id: userId }) : query.update(row ?? {});
  if (op === 'update') {
    for (const [k, v] of Object.entries(match ?? {})) q = q.eq(k, v);
  }
  const { error } = await q;
  return error?.message ?? null;
}

// ---- Lecture : réseau d'abord, cache en secours -------------------------

export interface FetchResult<T> {
  data: T[];
  fromCache: boolean;
}

export async function fetchWithCache<T>(
  table: OpTable,
  userId: string,
  select = '*',
): Promise<FetchResult<T>> {
  const cacheKey = `${userId}:${table}`;
  if (!navigator.onLine) {
    const cached = await cacheGet<T[]>(cacheKey);
    return { data: cached ?? [], fromCache: true };
  }
  try {
    const { data, error } = await supabase.from(table).select(select);
    if (error) throw error;
    await cachePut(cacheKey, data);
    return { data: (data as T[]) ?? [], fromCache: false };
  } catch {
    const cached = await cacheGet<T[]>(cacheKey);
    return { data: cached ?? [], fromCache: true };
  }
}

// ---- Synchronisation automatique ---------------------------------------

let syncing = false;

export async function trySync(): Promise<boolean> {
  if (syncing || !navigator.onLine) return false;
  syncing = true;
  setState('syncing');
  try {
    const { data: sess } = await supabase.auth.getSession();
    const userId = sess.session?.user.id;
    if (!userId) return false;
    const { sent } = await syncQueue(userId);
    await refreshPending();
    return sent > 0 || pendingCount === 0;
  } catch {
    return false;
  } finally {
    syncing = false;
    setState(navigator.onLine ? (pendingCount > 0 ? 'online' : 'online') : 'offline');
  }
}

export function initConnectionListeners(): () => void {
  const onOnline = () => {
    setState('online');
    void trySync();
  };
  const onOffline = () => setState('offline');
  window.addEventListener('online', onOnline);
  window.addEventListener('offline', onOffline);
  void refreshPending();
  // Tenter une synchro au démarrage si des actions sont en attente
  if (navigator.onLine) void trySync();
  return () => {
    window.removeEventListener('online', onOnline);
    window.removeEventListener('offline', onOffline);
  };
}

export type { QueuedAction };
