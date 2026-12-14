import { getClient, getSession } from './supabase.service.js';
import { listMine } from './profiles-remote.service.js';
import { followedFilter, isUuid, postFields, postFromRow, eventSummary, POST_PAGE } from './posts-logic.js';
import { uploadSocialImage, signSocialImages, removeSocialImage } from './social-media.service.js';

export const EVENT_RELATIONS = 'id,title,authorArtist:artist_profiles!events_artist_id_fkey(status),authorVenue:venue_profiles!events_venue_id_fkey(status)';
const PROFILE_FIELDS = 'name,slug,status';
const COLUMNS = `id,artist_id,venue_id,body,image_path,created_at,updated_at,artist:artist_profiles!social_posts_artist_id_fkey(${PROFILE_FIELDS}),venue:venue_profiles!social_posts_venue_id_fkey(${PROFILE_FIELDS}),event:events!social_posts_event_id_fkey(${EVENT_RELATIONS})`;
const kindColumn = (kind) => kind === 'foro' ? 'venue_id' : 'artist_id';

async function clientOrError() {
  const client = await getClient();
  if (!client) throw new Error('comunidad-sin-configuracion');
  return client;
}

async function mapPosts(client, rows) {
  const urls = await signSocialImages(client, rows.map((row) => row.image_path));
  return rows.map((row) => postFromRow(row, urls)).filter(Boolean);
}

export async function listPosts({ offset = 0, followed = null, author = null } = {}) {
  const client = await clientOrError();
  let request = client.from('social_posts').select(COLUMNS);
  if (followed) {
    const filter = followedFilter(followed);
    if (!filter) return { posts: [], next: null };
    request = request.or(filter);
  }
  if (author) {
    if (!isUuid(author.id) || !['artista', 'foro'].includes(author.kind)) return { posts: [], next: null };
    request = request.eq(kindColumn(author.kind), author.id);
  }
  const { data, error } = await request.order('created_at', { ascending: false }).order('id', { ascending: false }).range(offset, offset + POST_PAGE);
  if (error) throw error;
  const rows = data || [];
  return { posts: await mapPosts(client, rows.slice(0, POST_PAGE)), next: rows.length > POST_PAGE ? offset + POST_PAGE : null };
}

export async function getPost(id) {
  if (!isUuid(id)) return null;
  const client = await clientOrError();
  const { data, error } = await client.from('social_posts').select(COLUMNS).eq('id', id).maybeSingle();
  if (error) throw error;
  return data ? (await mapPosts(client, [data]))[0] || null : null;
}

export async function creatorAccess() {
  const session = await getSession();
  if (!session || session.user?.is_anonymous) return [];
  const groups = await Promise.all(['artista', 'foro'].map(async (kind) => (await listMine(kind))
    .filter((profile) => profile.status === 'published').map(({ id, name }) => ({ kind, id, name }))));
  return groups.flat();
}

export async function listLinkableEvents() {
  const client = await clientOrError();
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { data, error } = await client.from('events').select(EVENT_RELATIONS).gte('starts_at', since).order('starts_at').limit(100);
  if (error) throw error;
  return (data || []).map(eventSummary).filter(Boolean);
}

export async function savePost({ author, body, eventId, photo, old = null, removePhoto = false }) {
  if (!old && (!isUuid(author?.id) || !['artista', 'foro'].includes(author.kind))) throw new Error('Elige el perfil que firma la publicación.');
  const client = await clientOrError();
  const fields = postFields(body, eventId, removePhoto ? null : undefined);
  const path = photo ? await uploadSocialImage('post', old?.author?.id || author.id, photo) : '';
  if (path) fields.image_path = path;
  try {
    const request = old ? client.from('social_posts').update(fields).eq('id', old.id)
      : client.from('social_posts').insert({ ...fields, [kindColumn(author.kind)]: author.id });
    const { data, error } = await request.select('id').maybeSingle();
    if (error) throw error;
    if (!data?.id) throw new Error('publicacion-no-disponible');
    if (old?.imagePath && (path || removePhoto)) void removeSocialImage(old.imagePath).catch(() => {});
    return data.id;
  } catch (error) {
    if (path) void removeSocialImage(path).catch(() => {});
    throw error;
  }
}

export async function deletePost(post) {
  const client = await clientOrError();
  const { data, error } = await client.from('social_posts').delete().eq('id', post.id).select('id').maybeSingle();
  if (error) throw error;
  if (!data?.id) throw new Error('publicacion-no-disponible');
  void removeSocialImage(post.imagePath).catch(() => {});
}
