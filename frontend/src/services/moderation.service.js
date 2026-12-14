// Moderación en Supabase: cambios a perfiles, eventos, historias, reportes y bajar contenido.
// Las admins las decide la RLS (public.is_admin()); el servicio solo arma las consultas.
import { getClient } from './supabase.service.js';
import { BUCKET } from './profiles-logic.js';
import { tableFor, LIST_LIMIT } from './profiles-admin-logic.js';
import { validateReport, validateReviewNote, reviewQueue, changeKind } from './moderation-logic.js';

async function client() {
  const sb = await getClient();
  if (!sb) throw new Error('sin-configurar');
  return sb;
}

const mediaUrlOf = (sb) => (path) => (path ? sb.storage.from(BUCKET).getPublicUrl(path).data?.publicUrl || '' : '');
const must = ({ data, error }) => { if (error) throw error; return data || []; };

// Propuestas de cambios a perfiles publicados, con la versión publicada al lado para comparar.
export async function listPendingChanges() {
  const sb = await client();
  const changes = must(await sb.from('profile_changes').select('*').eq('status', 'pending')
    .order('submitted_at', { ascending: true }).limit(LIST_LIMIT));
  const ids = (kind) => changes.filter((row) => changeKind(row) === kind).map((row) => row.artist_id || row.venue_id);
  const current = async (kind) => {
    const list = ids(kind);
    if (!list.length) return [];
    return must(await sb.from(tableFor(kind)).select('id,slug,name,data,avatar_path,cover_path').in('id', list));
  };
  const [artists, venues] = await Promise.all([current('artista'), current('foro')]);
  const live = new Map([...artists, ...venues].map((row) => [row.id, row]));
  return { rows: reviewQueue(changes, changeKind).map((row) => ({ ...row, live: live.get(row.artist_id || row.venue_id) || null })), mediaUrl: mediaUrlOf(sb) };
}

export async function decideChange(id, decision, note) {
  const check = validateReviewNote(decision, note);
  if (!check.ok) throw new Error(check.error);
  const sb = await client();
  const { error } = await sb.rpc('review_profile_change', { p_change_id: id, p_decision: decision, p_note: check.note });
  if (error) throw error;
}

// Eventos o historias en revisión, con el nombre del perfil que los publica.
export async function listPendingContent(table) {
  const sb = await client();
  const columns = table === 'events'
    ? 'id,artist_id,venue_id,title,starts_at,description,place,price,category,image_path,created_at'
    : 'id,artist_id,venue_id,image_path,caption,created_at';
  const rows = must(await sb.from(table).select(columns).eq('status', 'pending').order('created_at', { ascending: true }).limit(LIST_LIMIT));
  const names = await profileNames(sb, rows);
  return { rows: reviewQueue(rows, changeKind, 'created_at').map((row) => ({ ...row, profileName: names.get(row.artist_id || row.venue_id) || 'Perfil' })), mediaUrl: mediaUrlOf(sb) };
}

async function profileNames(sb, rows) {
  const pick = (column) => [...new Set(rows.map((row) => row[column]).filter(Boolean))];
  const read = async (table, list) => (list.length ? must(await sb.from(table).select('id,name').in('id', list)) : []);
  const [artists, venues] = await Promise.all([read('artist_profiles', pick('artist_id')), read('venue_profiles', pick('venue_id'))]);
  return new Map([...artists, ...venues].map((row) => [row.id, row.name]));
}

// Aprobar, rechazar o bajar (status = 'rejected') un evento o una historia.
export async function decideContent(table, id, decision, note) {
  if (!['events', 'stories'].includes(table)) throw new Error('tabla-no-valida');
  const check = validateReviewNote(decision, note);
  if (!check.ok) throw new Error(check.error);
  const sb = await client();
  const data = must(await sb.from(table).update({ status: decision === 'published' ? 'published' : 'rejected', review_note: check.note }).eq('id', id).select('id'));
  if (!data.length) throw new Error('no-encontrado');
}

export async function deleteContent(table, id) {
  if (!['events', 'stories'].includes(table)) throw new Error('tabla-no-valida');
  const sb = await client();
  const data = must(await sb.from(table).delete().eq('id', id).select('id'));
  if (!data.length) throw new Error('no-encontrado');
}

// Despublica un perfil (queda «Rechazado» con la nota; el dueño la ve y puede corregir y reenviar).
export async function unpublishProfile(kind, id, note) {
  const check = validateReviewNote('rejected', note);
  if (!check.ok) throw new Error(check.error);
  const sb = await client();
  const data = must(await sb.from(tableFor(kind)).update({ status: 'rejected', review_note: check.note }).eq('id', id).eq('status', 'published').select('id'));
  if (!data.length) throw new Error('perfil-no-encontrado');
}

// Lo publicado, para bajarlo desde Mi cuenta: perfiles y eventos próximos.
export async function listPublished() {
  const sb = await client();
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const [artists, venues, events] = await Promise.all([
    sb.from('artist_profiles').select('id,slug,name,published_at').eq('status', 'published').order('published_at', { ascending: false }).limit(LIST_LIMIT),
    sb.from('venue_profiles').select('id,slug,name,published_at').eq('status', 'published').order('published_at', { ascending: false }).limit(LIST_LIMIT),
    sb.from('events').select('id,artist_id,venue_id,title,starts_at').eq('status', 'published').gte('starts_at', since).order('starts_at', { ascending: true }).limit(LIST_LIMIT),
  ]);
  return {
    profiles: [...must(artists).map((row) => ({ ...row, kind: 'artista' })), ...must(venues).map((row) => ({ ...row, kind: 'foro' }))],
    events: must(events),
  };
}

// Reportes: cualquier cuenta con sesión los envía; solo las admins los leen.
export async function sendReport(fields) {
  const check = validateReport(fields);
  if (!check.ok) throw new Error(check.error);
  const sb = await client();
  const { error } = await sb.from('reports').insert(check.value);
  if (error) throw error;
}

// Reportes abiertos con el nombre (y slug) de lo reportado, para abrirlo antes de decidir.
export async function listOpenReports() {
  const sb = await client();
  const reports = must(await sb.from('reports').select('id,item_type,item_id,reason,details,created_at').eq('status', 'open')
    .order('created_at', { ascending: true }).limit(LIST_LIMIT));
  const idsOf = (type) => [...new Set(reports.filter((r) => r.item_type === type).map((r) => r.item_id))];
  const read = async (table, columns, ids) => (ids.length ? must(await sb.from(table).select(columns).in('id', ids)) : []);
  const [artists, venues, events] = await Promise.all([
    read('artist_profiles', 'id,slug,name,status', idsOf('artista')),
    read('venue_profiles', 'id,slug,name,status', idsOf('foro')),
    read('events', 'id,title,status', idsOf('evento')),
  ]);
  const targets = new Map([...artists, ...venues, ...events].map((row) => [row.id, row]));
  return reports.map((report) => ({ ...report, target: targets.get(report.item_id) || null }));
}

export async function resolveReport(id, note) {
  const text = String(note || '').trim().slice(0, 500) || null;
  const sb = await client();
  const data = must(await sb.from('reports').update({ status: 'resolved', resolution_note: text }).eq('id', id).select('id'));
  if (!data.length) throw new Error('reporte-no-encontrado');
}
