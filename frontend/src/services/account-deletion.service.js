// Borrar la cuenta: primero las fotos de la carpeta propia del bucket, luego public.delete_my_account()
// (borra auth.users y todo lo demás en cascada). Al final cierra la sesión y limpia este navegador.
import { getClient } from './supabase.service.js';
import { BUCKET } from './profiles-logic.js';
import { splitListing, chunk } from './moderation-logic.js';

async function listAll(storage, prefix, depth = 0) {
  if (depth > 4) return [];
  const { data, error } = await storage.list(prefix, { limit: 1000 });
  if (error) throw error;
  const { files, folders } = splitListing(prefix, data);
  const nested = await Promise.all(folders.map((folder) => listAll(storage, folder, depth + 1)));
  return [...files, ...nested.flat()];
}

export async function deleteMyAccount() {
  const sb = await getClient();
  if (!sb) throw new Error('sin-configurar');
  const { data } = await sb.auth.getSession();
  const uid = data?.session?.user?.id;
  if (!uid) throw new Error('sin-sesion');
  const storage = sb.storage.from(BUCKET);
  const paths = await listAll(storage, uid);
  for (const batch of chunk(paths)) {
    const { error } = await storage.remove(batch);
    if (error) throw error;
  }
  const { error } = await sb.rpc('delete_my_account');
  if (error) throw error;
  await sb.auth.signOut().catch(() => {});
  try {
    Object.keys(window.localStorage).filter((key) => key.startsWith('cuicoyan') || key.startsWith('sb-')).forEach((key) => window.localStorage.removeItem(key));
  } catch { /* sin almacenamiento local */ }
}
