// Historias agrupadas por perfil (id de las páginas: sb-<uuid>).
import { eventSummary, isSocialMediaPath } from './posts-logic.js';
export const CAPTION_MAX = 200;

export function groupStories(rows, kind, mediaUrl, now = Date.now()) {
  const column = kind === 'foro' ? 'venue_id' : 'artist_id';
  const groups = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row?.[column] || !(Date.parse(row.expires_at) > now)) continue;
    const path = String(row.image_path || '');
    const imagePath = isSocialMediaPath(path) ? path : '';
    const url = imagePath ? '' : mediaUrl(path);
    if (!imagePath && !url) continue;
    const key = `sb-${row[column]}`;
    const story = { id: row.id, url, imagePath, caption: String(row.caption || '').slice(0, CAPTION_MAX), createdAt: row.created_at, expiresAt: row.expires_at, event: eventSummary(row.event) };
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(story);
  }
  for (const stories of groups.values()) stories.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  return groups;
}
