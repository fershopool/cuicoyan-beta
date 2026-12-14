// Eventos en Supabase. Sin tabla o sin red la lectura sale vacía y la agenda sigue igual.
import { getClient } from './supabase.service.js';
import { uploadImage } from './profiles-remote.service.js';
import { BUCKET, imageFileName } from './profiles-logic.js';

const COLUMNS = 'id,artist_id,venue_id,title,starts_at,description,place,price,category,image_path';
// El dueño también ve el estado de revisión de sus eventos.
const OWN_COLUMNS = `${COLUMNS},status,review_note`;
const column = (kind) => (kind === 'foro' ? 'venue_id' : 'artist_id');

// Desde ayer en adelante: un evento de hoy no desaparece al empezar. Solo eventos aprobados
// (la RLS ya lo exige para el público; el filtro evita mostrarle al dueño los suyos en revisión).
export async function fetchUpcomingEvents() {
  try {
    const sb = await getClient();
    if (!sb) return { rows: [], mediaUrl: () => '' };
    const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const { data, error } = await sb.from('events').select(COLUMNS).eq('status', 'published').gte('starts_at', since).order('starts_at', { ascending: true }).limit(200);
    return { rows: error ? [] : data, mediaUrl: (path) => sb.storage.from(BUCKET).getPublicUrl(path).data?.publicUrl || '' };
  } catch { return { rows: [], mediaUrl: () => '' }; }
}

export async function listProfileEvents(kind, profileId) {
  const sb = await getClient();
  const { data, error } = await sb.from('events').select(OWN_COLUMNS).eq(column(kind), profileId).order('starts_at', { ascending: false }).limit(50);
  if (error) throw error;
  return data || [];
}

export async function createEvent(kind, profileId, fields, image) {
  const image_path = image ? await uploadImage(kind, profileId, image, imageFileName('event', image.type)) : null;
  const sb = await getClient();
  const { error } = await sb.from('events').insert({ ...fields, [column(kind)]: profileId, image_path });
  if (error) throw error;
}

export async function deleteEvent(id) {
  const sb = await getClient();
  const { data, error } = await sb.from('events').delete().eq('id', id).select('id');
  if (error) throw error;
  if (!data?.length) throw new Error('evento-no-encontrado');
}
