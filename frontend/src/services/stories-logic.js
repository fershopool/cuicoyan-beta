// Historias: filas de public.stories agrupadas por perfil (id de las páginas: `sb-<uuid>`). Probada en tests.
export const CAPTION_MAX = 200;

export function groupStories(rows, kind, mediaUrl, now = Date.now()) {
  const column = kind === 'foro' ? 'venue_id' : 'artist_id';
  const groups = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row?.[column] || !(Date.parse(row.expires_at) > now)) continue;
    const url = mediaUrl(String(row.image_path || ''));
    if (!url) continue;
    const key = `sb-${row[column]}`;
    const story = { id: row.id, url, caption: String(row.caption || '').slice(0, CAPTION_MAX), createdAt: row.created_at };
    groups.set(key, [...(groups.get(key) || []), story].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)));
  }
  return groups;
}
