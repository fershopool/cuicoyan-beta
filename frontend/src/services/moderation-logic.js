// Lógica pura de moderación: reportes, notas de revisión, estados de eventos e historias y borrado de cuenta.
// Sin DOM ni red. Probada en tests/moderation-logic.test.mjs.
import { NOTE_MIN, NOTE_MAX } from './profiles-admin-logic.js';

export const REPORT_REASONS = [
  ['spam', 'Spam o publicidad engañosa'],
  ['falso', 'Información falsa o suplantación'],
  ['ofensivo', 'Acoso, odio o contenido ofensivo'],
  ['derechos', 'Usa fotos o textos sin permiso'],
  ['datos-personales', 'Publica datos personales de alguien'],
  ['peligroso', 'Peligroso o ilegal'],
  ['otro', 'Otro motivo'],
];
export const REPORT_DETAILS_MAX = 1000;
export const ITEM_TYPES = { artista: 'Artista', foro: 'Foro', evento: 'Evento', historia: 'Historia' };
export const CONTENT_STATUS_LABELS = { pending: 'En revisión', published: 'Publicado', rejected: 'No aprobado' };
export const DELETE_CONFIRM_WORD = 'BORRAR';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value) => typeof value === 'string' && UUID.test(value);

export const reasonLabel = (reason) => REPORT_REASONS.find(([value]) => value === reason)?.[1] || 'Otro motivo';
export const contentStatusLabel = (status) => CONTENT_STATUS_LABELS[status] || CONTENT_STATUS_LABELS.pending;

// Qué se reporta a partir de un elemento de las páginas. Solo lo publicado por la comunidad (id `sb-` o `sbe-`)
// y las historias (su id es el uuid) se reportan desde la app; el contenido editorial se corrige por el correo de contacto. Devuelve null si no aplica.
export function reportTarget(type, item) {
  const id = String(item?.id || '');
  const prefix = { evento: 'sbe-', historia: '' }[type] ?? 'sb-';
  if (!ITEM_TYPES[type] || !id.startsWith(prefix)) return null;
  const itemId = id.slice(prefix.length);
  return isUuid(itemId) ? { itemType: type, itemId } : null;
}

export function validateReport({ itemType, itemId, reason, details } = {}) {
  if (!ITEM_TYPES[itemType] || !isUuid(itemId)) return { ok: false, error: 'No pudimos identificar qué quieres reportar.' };
  if (!REPORT_REASONS.some(([value]) => value === reason)) return { ok: false, error: 'Elige un motivo.' };
  const text = typeof details === 'string' ? details.trim() : '';
  if (text.length > REPORT_DETAILS_MAX) return { ok: false, error: `El detalle no puede superar ${REPORT_DETAILS_MAX} caracteres.` };
  if (reason === 'otro' && text.length < 10) return { ok: false, error: 'Cuéntanos en al menos 10 caracteres qué pasa.' };
  return { ok: true, value: { item_type: itemType, item_id: itemId, reason, details: text } };
}

// Nota para aprobar (opcional) o para rechazar / bajar contenido (obligatoria, mínimo NOTE_MIN).
export function validateReviewNote(decision, note) {
  const text = typeof note === 'string' ? note.trim() : '';
  if (text.length > NOTE_MAX) return { ok: false, error: `La nota no puede superar ${NOTE_MAX} caracteres.` };
  if (decision !== 'published' && text.length < NOTE_MIN) {
    return { ok: false, error: `Escribe una nota de al menos ${NOTE_MIN} caracteres para la persona.` };
  }
  return { ok: true, note: text || null };
}

const time = (value) => { const t = Date.parse(value); return Number.isNaN(t) ? Infinity : t; };

// Lista de revisión: marca el tipo y ordena del envío más antiguo al más reciente.
export function reviewQueue(rows, kindOf, dateField = 'submitted_at') {
  return (Array.isArray(rows) ? rows : [])
    .filter(Boolean)
    .map((row) => ({ ...row, kind: kindOf(row) }))
    .sort((a, b) => time(a[dateField]) - time(b[dateField]));
}

export const changeKind = (row) => (row?.venue_id ? 'foro' : 'artista');
export const changeProfileId = (row) => row?.artist_id || row?.venue_id || '';

// Confirmación escrita para borrar la cuenta: hay que escribir BORRAR (sin importar mayúsculas ni espacios).
export const deletionConfirmed = (text) => String(text || '').trim().toUpperCase() === DELETE_CONFIRM_WORD;

// Entradas de `storage.list`: las carpetas vienen sin id. Devuelve rutas completas de archivos y de subcarpetas.
export function splitListing(prefix, entries) {
  const files = [];
  const folders = [];
  for (const entry of Array.isArray(entries) ? entries : []) {
    const name = String(entry?.name || '');
    if (!name || name === '.emptyFolderPlaceholder' || name.includes('/') || name === '..') continue;
    const path = `${prefix}/${name}`;
    if (entry.id === null || entry.id === undefined) folders.push(path); else files.push(path);
  }
  return { files, folders };
}

// Lotes para borrar archivos sin pasar el límite de la API.
export function chunk(list, size = 100) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}
