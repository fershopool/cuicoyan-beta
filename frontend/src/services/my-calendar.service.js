import { isPublicListing } from '../config/public-release.js';

export const CALENDAR_KEY = 'cuicoyan:v1:my-calendar';
export const CALENDAR_CHANGED = 'cuicoyan:my-calendar-changed';
export const CALENDAR_LABELS = Object.freeze({ planned: 'Quiero ir', attended: 'Ya fui' });
const maxEntries = 300;
const bounded = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const slugOf = (value) => typeof value === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && value.length <= 180 ? value : '';
const instant = (value) => typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? new Date(value).toISOString() : '';
const store = () => { try { return globalThis.localStorage; } catch { return null; } };

export function calendarSnapshot(event) {
  const slug = slugOf(event?.slug);
  const startsAt = instant(event?.startsAt);
  const title = bounded(event?.title, 180);
  if (!slug || !startsAt || !title) return null;
  return { slug, startsAt, title, venueName: bounded(event.venueName, 180), cancelled: event.cancelled === true };
}

export function getCalendar(storage = store()) {
  try {
    const rows = JSON.parse(storage?.getItem(CALENDAR_KEY) || '[]');
    if (!Array.isArray(rows)) return [];
    const unique = new Map();
    for (const row of rows.slice(0, maxEntries)) {
      const event = calendarSnapshot(row);
      if (event && Object.hasOwn(CALENDAR_LABELS, row.status)) unique.set(event.slug, { ...event, status: row.status });
    }
    return [...unique.values()];
  } catch { return []; }
}

export function calendarCanSet(event, status, now = new Date()) {
  const item = calendarSnapshot(event);
  if (!item || item.cancelled || !Object.hasOwn(CALENDAR_LABELS, status)) return false;
  return status === 'attended' ? Date.parse(item.startsAt) <= +now : Date.parse(item.startsAt) > +now;
}

export function setCalendar(event, status, { storage = store(), now = new Date() } = {}) {
  const item = calendarSnapshot(event);
  if (!item || !storage) return { ok: false, reason: 'unavailable' };
  const rows = getCalendar(storage);
  const existing = rows.find((row) => row.slug === item.slug);
  if (status !== null && (!calendarCanSet(event, status, now) || (!existing && !isPublicListing(event)))) return { ok: false, reason: 'not-available' };
  if (status !== null && !existing && rows.length >= maxEntries) return { ok: false, reason: 'full' };
  const next = rows.filter((row) => row.slug !== item.slug);
  if (status !== null) next.push({ ...item, status });
  try {
    storage.setItem(CALENDAR_KEY, JSON.stringify(next));
  } catch { return { ok: false, reason: 'unavailable' }; }
  return { ok: true, status };
}

export function resolveCalendarRows(rows, lookup, now = new Date()) {
  return rows.map((row) => {
    const live = lookup?.(row.slug);
    const fresh = isPublicListing(live) && calendarSnapshot(live);
    return { ...row, ...(fresh || {}), status: row.status, available: Boolean(fresh), past: Date.parse((fresh || row).startsAt) <= +now };
  });
}
