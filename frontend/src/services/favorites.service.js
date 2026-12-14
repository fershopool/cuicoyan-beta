import { toRemoteFavorite, fromRemoteRows, mergeFavorites } from './supabase-logic.js';
import { isConfigured, fetchFavorites, upsertFavorite, deleteFavorite } from './supabase.service.js';

// Sin sesión: favoritos en localStorage, como antes. Con sesión: además se espejan en public.favorites.
const KEY = 'cuicoyan:v1:favorites';
const REMOVED = 'cuicoyan:v1:favorites-removed'; // borrados que no llegaron al servidor
const idOf = (item) => `${item.type}:${item.id}`;
const storeKey = (key, user = remoteUserId) => user ? `${key}:account:${user}` : key;
const cached = new Map();
function removed() { try { const value = JSON.parse(localStorage.getItem(storeKey(REMOVED)) || '[]'); return Array.isArray(value) ? value : []; } catch { return []; } }
function setRemoved(value) { try { localStorage.setItem(storeKey(REMOVED), JSON.stringify(value.slice(-500))); } catch { /* sin almacenamiento */ } }
let remoteUserId = null; // solo en memoria

function read() { try { const value = JSON.parse(localStorage.getItem(storeKey(KEY)) || '[]'); return Array.isArray(value) ? value : []; } catch { return cached.get(storeKey(KEY)) || []; } }
function write(value) { cached.set(storeKey(KEY), value); try { localStorage.setItem(storeKey(KEY), JSON.stringify(value.slice(0, 500))); } catch { /* memoria temporal */ } }
export const getFavorites = () => read();
export const isFavorite = (type, id) => read().some((item) => item.type === type && item.id === id);

export function toggleFavorite(type, id) {
  const current = read();
  const exists = current.some((item) => item.type === type && item.id === id);
  const next = exists ? current.filter((item) => !(item.type === type && item.id === id)) : [...current, { type, id }];
  write(next);
  const row = remoteUserId ? toRemoteFavorite(remoteUserId, { type, id }) : null;
  setRemoved(removed().filter((key) => key !== idOf({ type, id })));
  // Sin red: el alta se sube en la siguiente sincronización; la baja se anota para repetirla.
  if (row) (exists ? deleteFavorite(row) : upsertFavorite(row)).catch(() => { if (exists && remoteUserId === row.user_id) setRemoved([...removed(), idOf({ type, id })]); });
  return !exists;
}

export const clearFavorites = () => { write([]); setRemoved([]); };

// Con sesión: une solo la caché de esta cuenta con lo remoto; nunca importa favoritos de otro perfil o del navegador anónimo. Devuelve true si cambió la lista local.
export async function syncFavorites(userId) {
  if (!userId || !isConfigured()) return false;
  const before = JSON.stringify(read());
  remoteUserId = userId;
  const all = fromRemoteRows(await fetchFavorites(userId));
  if (remoteUserId !== userId) return false;
  const gone = new Set(removed());
  const remote = all.filter((item) => !gone.has(idOf(item)));
  await Promise.all(all.filter((item) => gone.has(idOf(item))).map((item) => deleteFavorite(toRemoteFavorite(userId, item)).then(() => { if (remoteUserId === userId) setRemoved(removed().filter((key) => key !== idOf(item))); }).catch(() => {})));
  if (remoteUserId !== userId) return false;
  const { merged, toUpload } = mergeFavorites(read(), remote);
  await Promise.all(toUpload.map((item) => upsertFavorite(toRemoteFavorite(userId, item)).catch(() => {})));
  if (remoteUserId !== userId) return false;
  write(merged);
  return JSON.stringify(merged) !== before;
}

export function endFavoritesSession() { remoteUserId = null; }
