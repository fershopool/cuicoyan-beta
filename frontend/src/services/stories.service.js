// Historias en Supabase. Sin configuración, sin tabla o sin red la lista sale vacía y la página sigue igual.
import { getClient, getSession } from './supabase.service.js';
import { listMine, uploadImage } from './profiles-remote.service.js';
import { BUCKET, imageFileName } from './profiles-logic.js';
import { safeMediaPath } from './published-logic.js';
import { groupStories, CAPTION_MAX } from './stories-logic.js';

export async function loadStories(kind) {
  try {
    const sb = await getClient();
    if (!sb) return new Map();
    const { data, error } = await sb.from('stories').select('id,artist_id,venue_id,image_path,caption,created_at,expires_at').eq('status', 'published').gt('expires_at', new Date().toISOString()).limit(300);
    if (error) return new Map();
    return groupStories(data, kind, (path) => (safeMediaPath(path) ? sb.storage.from(BUCKET).getPublicUrl(path).data?.publicUrl || '' : ''));
  } catch { return new Map(); }
}

// Perfiles publicados de la cuenta (los únicos que pueden publicar historias) y si la cuenta administra.
export async function myStoryAccess(kind) {
  try {
    if (!(await getSession())) return { profiles: [], admin: false };
    const sb = await getClient();
    const [mine, admin] = await Promise.all([listMine(kind), sb.rpc('is_admin')]);
    return { profiles: mine.filter((profile) => profile.status === 'published'), admin: admin.data === true };
  } catch { return { profiles: [], admin: false }; }
}

export async function createStory(kind, profileId, blob, caption) {
  const path = await uploadImage(kind, profileId, blob, imageFileName('story', blob.type));
  const sb = await getClient();
  const column = kind === 'foro' ? 'venue_id' : 'artist_id';
  const { error } = await sb.from('stories').insert({ [column]: profileId, image_path: path, caption: String(caption || '').trim().slice(0, CAPTION_MAX) });
  if (error) throw error;
}

export async function deleteStory(id) {
  const sb = await getClient();
  const { data, error } = await sb.from('stories').delete().eq('id', id).select('id');
  if (error) throw error;
  if (!data?.length) throw new Error('historia-no-encontrada');
}
