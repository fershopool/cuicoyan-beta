// Historias en Supabase. Las fotos nuevas usan acceso temporal; las de beta conservan compatibilidad.
import { getClient, getSession } from './supabase.service.js';
import { socialAvailable, isMissingSocialSchema } from './social-readiness.service.js';
import { listMine, uploadImage } from './profiles-remote.service.js';
import { BUCKET, imageFileName } from './profiles-logic.js';
import { safeMediaPath } from './published-logic.js';
import { groupStories, CAPTION_MAX } from './stories-logic.js';
import { EVENT_RELATIONS } from './posts.service.js';
import { isUuid, SOCIAL_BUCKET, MEDIA_TTL_SECONDS, isSocialMediaPath } from './posts-logic.js';
import { uploadSocialImage, removeSocialImage } from './social-media.service.js';

export async function loadStories(kind) {
  const sb = await getClient();
  if (!sb) return new Map();
  const column = kind === 'foro' ? 'venue_id' : 'artist_id';
  const base ='id,artist_id,venue_id,image_path,caption,created_at,expires_at';
  const read = (fields) => sb.from('stories').select(fields).not(column, 'is', null)
    .gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false }).limit(300);
  let {data,error} = await read(`${base},event:events!stories_event_id_fkey(${EVENT_RELATIONS})`);
  if (isMissingSocialSchema(error)) ({data,error} = await read(base));
  if (error) throw error;
  return groupStories(data, kind, (path) => (safeMediaPath(path) ? sb.storage.from(BUCKET).getPublicUrl(path).data?.publicUrl || '' : ''));
}

export async function storyImageUrl(story) {
  if (!(Date.parse(story.expiresAt) > Date.now())) return '';
  if (!story.imagePath) return story.url;
  const sb = await getClient();
  if (!sb) return '';
  const ttl = Math.min(MEDIA_TTL_SECONDS, Math.floor((Date.parse(story.expiresAt) - Date.now()) / 1000));
  if (ttl < 1) return '';
  const { data, error } = await sb.storage.from(SOCIAL_BUCKET).createSignedUrl(story.imagePath, ttl);
  return error ? '' : data?.signedUrl || '';
}

// Solo los perfiles aprobados crean historias; la RLS vuelve a comprobarlo en cada escritura.
export async function myStoryAccess(kind) {
  try {
    const session = await getSession();
    if (!session || session.user?.is_anonymous) return { profiles: [], admin: false };
    const sb = await getClient();
    const [mine, admin] = await Promise.all([listMine(kind), sb.rpc('is_admin')]);
    return { profiles: mine.filter((profile) => profile.status === 'published'), admin: admin.data === true };
  } catch { return { profiles: [], admin: false }; }
}

export async function createStory(kind, profileId, blob, caption, eventId = '') {
  if (!isUuid(profileId) || (eventId && !isUuid(eventId))) throw new Error('El perfil o el evento ya no está disponible.');
  const sb = await getClient();
  if (!sb) throw new Error('comunidad-sin-configuracion');
  if (!await socialAvailable()) {
    if (eventId) throw new Error('Las historias vinculadas estarán disponibles al activar Comunidad.');
    const path = await uploadImage(kind, profileId, blob, imageFileName('story', blob.type));
    const { error } = await sb.from('stories').insert({ [kind === 'foro' ? 'venue_id' : 'artist_id']:profileId, image_path:path, caption:String(caption || '').trim().slice(0,CAPTION_MAX) });
    if(error) throw error;
    return;
  }
  const path = await uploadSocialImage('story', profileId, blob);
  try {
    const column = kind === 'foro' ? 'venue_id' : 'artist_id';
    const { error } = await sb.from('stories').insert({ [column]: profileId, image_path: path, caption: String(caption || '').trim().slice(0, CAPTION_MAX), event_id: eventId || null });
    if (error) throw error;
  } catch (error) {
    void removeSocialImage(path).catch(() => {});
    throw error;
  }
}

export async function deleteStory({ id, imagePath }) {
  const sb = await getClient();
  if (!sb) throw new Error('comunidad-sin-configuracion');
  const { data, error } = await sb.from('stories').delete().eq('id', id).select('id');
  if (error) throw error;
  if (!data?.length) throw new Error('historia-no-encontrada');
  if (isSocialMediaPath(imagePath)) void removeSocialImage(imagePath).catch(() => {});
}
