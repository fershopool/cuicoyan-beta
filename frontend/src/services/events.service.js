// La lectura admite la beta antigua durante la migración; las escrituras nuevas no se simulan.
import { getClient } from './supabase.service.js';
import { uploadImage } from './profiles-remote.service.js';
import { BUCKET, imageFileName } from './profiles-logic.js';

const COLUMNS = 'id,artist_id,venue_id,title,starts_at,description,place,price,category,image_path';
const FULL = COLUMNS + ',cancelled,changed_at,event_credits(id,artist_id,venue_id,accepted)';
const column = (kind) => (kind === 'foro' ? 'venue_id' : 'artist_id');
const media = (sb) => (path) => sb.storage.from(BUCKET).getPublicUrl(path).data?.publicUrl || '';
const read = async (query) => {
  const { data, error } = await query;
  if (error) throw error;
  return data || [];
};
const requireMutation = async (query) => {
  const rows = await read(query.select('id'));
  if (!rows.length) throw new Error('La información cambió o no tienes permiso. Actualiza la página.');
};
async function rowsFor(sb, filter) {
  const request = (fields) => filter(sb.from('events').select(fields));
  const { data, error } = await request(FULL);
  if (!error) return data || [];
  if (!['42703', 'PGRST200', 'PGRST204'].includes(error.code)) throw error;
  return read(request(COLUMNS));
}
export async function fetchUpcomingEvents() {
  try {
    const sb = await getClient();
    if (!sb) return { rows: [], mediaUrl: () => '' };
    const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const rows = await rowsFor(sb, (q) => q.gte('starts_at', since).order('starts_at', { ascending: true }).limit(200));
    return { rows: rows.filter((r) => !r.cancelled), mediaUrl: media(sb) };
  } catch { return { rows: [], mediaUrl: () => '' }; }
}

// Enlaces compartidos, incluso si salió de la agenda, se canceló o superó el límite de la lista.
export async function fetchEventById(id) {
  const sb = await getClient();
  if (!sb) return null;
  const [row] = await rowsFor(sb, (q) => q.eq('id', id).limit(1));
  return row ? { row, mediaUrl: media(sb) } : null;
}
export async function listProfileEvents(kind, profileId) {
  const sb = await getClient();
  return rowsFor(sb, (q) => q.eq(column(kind), profileId).order('starts_at', { ascending: false }).limit(50));
}
export async function createEvent(kind, profileId, fields, image) {
  const image_path = image ? await uploadImage(kind, profileId, image, imageFileName('event', image.type)) : null;
  const sb = await getClient();
  await read(sb.from('events').insert({ ...fields, [column(kind)]: profileId, image_path }));
}
export async function updateEvent(row, fields) {
  const sb = await getClient();
  await requireMutation(sb.from('events').update(fields).eq('id', row.id).eq('changed_at', row.changed_at).eq('cancelled', false));
}
export async function inviteProfile(eventId, kind, id) {
  const sb = await getClient();
  await read(sb.from('event_credits').insert({ event_id: eventId, [column(kind)]: id }));
}
export async function listInvitations(kind, id) {
  const sb = await getClient();
  return read(sb.from('event_credits').select('id,event_id,accepted,events(title,starts_at,cancelled)').eq(column(kind), id).limit(100));
}
export async function answerInvitation(id, accept) {
  const sb = await getClient();
  const query = sb.from('event_credits');
  await requireMutation((accept ? query.update({ accepted: true }) : query.delete()).eq('id', id));
}
export async function myPlans(userId, eventId = '') {
  const sb = await getClient();
  const query = sb.from('event_responses').select('event_id,response,seen_change,events(title,starts_at,cancelled,changed_at)').eq('user_id', userId);
  return read(eventId ? query.eq('event_id', eventId) : query.order('seen_change', { ascending: false }).limit(100));
}
export async function setPlan(userId, eventId, current, next, version) {
  const sb = await getClient();
  const table = sb.from('event_responses');
  if (!current && next) return read(table.insert({ event_id: eventId, response: next, seen_change: version }));
  const query = next ? table.update({ response: next, seen_change: version }) : table.delete();
  const rows = await read(query.eq('user_id', userId).eq('event_id', eventId).select('event_id'));
  if (!rows.length) throw new Error('Actualiza tus planes.');
}

export async function deleteLegacyEvent(id) {
  const sb = await getClient();
  await requireMutation(sb.from('events').delete().eq('id',id));
}
