import { getClient, getSession } from './supabase.service.js';
import { IMAGE_TYPES, validateImage } from './profiles-logic.js';
import { isUuid, isSocialMediaPath, SOCIAL_BUCKET, MEDIA_TTL_SECONDS } from './posts-logic.js';

export async function uploadSocialImage(kind, profileId, blob) {
  const errorMessage = validateImage({ type: blob?.type, size: blob?.size });
  if (errorMessage) throw new Error(errorMessage);
  const [client, session] = await Promise.all([getClient(), getSession()]);
  const uid = session?.user?.id;
  if (!client || !isUuid(uid) || !isUuid(profileId) || !['post', 'story'].includes(kind)) throw new Error('Inicia sesión para subir una foto.');
  const path = `${profileId}/${kind}/${crypto.randomUUID()}.${IMAGE_TYPES[blob.type]}`;
  const { error } = await client.storage.from(SOCIAL_BUCKET).upload(path, blob, {
    contentType: blob.type, cacheControl: '60', upsert: false,
  });
  if (error) throw error;
  return path;
}

export async function signSocialImages(client, paths) {
  const valid = [...new Set(paths.filter(isSocialMediaPath))];
  if (!valid.length) return new Map();
  // Las fotos son un complemento. Si falla Storage, deja disponible el contenido escrito.
  try {
    const { data, error } = await client.storage.from(SOCIAL_BUCKET).createSignedUrls(valid, MEDIA_TTL_SECONDS);
    if (error) return new Map();
    return new Map((data || []).filter((row) => row.path && row.signedUrl && !row.error).map((row) => [row.path, row.signedUrl]));
  } catch { return new Map(); }
}

export async function removeSocialImage(path) {
  if (!isSocialMediaPath(path)) return;
  const client = await getClient();
  if (!client) return;
  await client.storage.from(SOCIAL_BUCKET).remove([path]);
}
