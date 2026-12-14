import { cleanText, safeHttpUrl } from './published-logic.js';

export const POST_MAX = 2000;
export const POST_PAGE = 15;
export const SOCIAL_BUCKET = 'social-media';
export const MEDIA_TTL_SECONDS = 120;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const SOCIAL_PATH = /^[0-9a-f-]{36}\/(post|story)\/[0-9a-f-]{36}\.(jpg|png|webp)$/;
export const isUuid = (id) => typeof id === 'string' && UUID.test(id);
export const isSocialMediaPath = (path) => typeof path === 'string' && SOCIAL_PATH.test(path);

export function cleanPostBody(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u0008\u000b-\u000c\u000e-\u001f\u007f-\u009f]/g, '').replace(/\r\n?/g, '\n').trim();
}

export function postFields(body, eventId, imagePath) {
  const clean = cleanPostBody(body);
  if (!clean || [...clean].length > POST_MAX) throw new Error(`Escribe una publicación de 1 a ${POST_MAX} caracteres.`);
  if (eventId && !isUuid(eventId)) throw new Error('El evento no es válido.');
  if (imagePath && !isSocialMediaPath(imagePath)) throw new Error('La foto no es válida.');
  return { body: clean, event_id: eventId || null, ...(imagePath === undefined ? {} : { image_path: imagePath || null }) };
}

export function eventSummary(event) {
  if (!isUuid(event?.id)) return null;
  const title = cleanText(event.title, 160);
  if (!title) return null;
  const visible = event.authorArtist?.status === 'published' || event.authorVenue?.status === 'published';
  return visible ? { id: event.id, title } : null;
}

export function postFromRow(row, imageUrls = new Map()) {
  if (!isUuid(row?.id) || Number.isNaN(Date.parse(row.created_at))) return null;
  if (Boolean(row.artist_id) === Boolean(row.venue_id)) return null;
  const kind = row.artist_id ? 'artista' : 'foro';
  const authorId = row.artist_id || row.venue_id;
  const author = row.artist_id ? row.artist : row.venue;
  if (!isUuid(authorId) || author?.status !== 'published' || !/^[a-z0-9-]{1,80}$/.test(author.slug)) return null;
  const name = cleanText(author.name, 120);
  const body = cleanPostBody(row.body);
  if (!name || !body) return null;
  const imagePath = isSocialMediaPath(row.image_path) ? row.image_path : '';
  return {
    id: row.id,
    author: { id: authorId, kind, name, slug: author.slug },
    body,
    imagePath,
    imageUrl: imagePath ? safeHttpUrl(imageUrls.get(imagePath)) : '',
    event: eventSummary(row.event),
    createdAt: row.created_at,
    edited: Date.parse(row.updated_at) > Date.parse(row.created_at),
  };
}

export function followedFilter(ids) {
  const list = [...new Set([...ids].filter(isUuid))];
  return list.length ? `artist_id.in.(${list.join(',')}),venue_id.in.(${list.join(',')})` : '';
}
