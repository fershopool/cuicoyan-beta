import calendar from '../data/official-calendar.json' with { type: 'json' };
import categories from '../data/categories.json' with { type: 'json' };
import { cityDay, cityDateTimeToInstant, EVENT_TIME_ZONE, shiftCityDay } from '../utils/cdmx-calendar.js';

export const OFFICIAL_SOURCE = 'agenda-oficial';
export const CARTELERA_CDMX = 'cartelera-cdmx';
export const CARTELERA_CDMX_URL = 'https://cartelera.cdmx.gob.mx/';

// Atribución editorial, no certificación del organizador. No basta con estar en
// CDMX ni con enlazar la portada, el buscador o un comunicado de otra fuente.
export function carteleraEventUrl(event) {
  if (!event || event.isDemo !== false || event.contentStatus !== 'published'
      || event.cancelled || event.needsReview) return '';
  const reference = event.source === OFFICIAL_SOURCE ? event
    : event.source === 'comunidad' ? event.officialReference : null;
  const href = officialSourceUrl(reference?.sourceUrl);
  if (!href || !civilDay(reference.sourceReviewedOn)) return '';
  const url = new URL(href);
  return url.hostname === 'cartelera.cdmx.gob.mx'
    && /^\/\d+\/\d{2}-\d{2}-\d{4}\/[^/]+\/?$/.test(url.pathname)
    ? href : '';
}
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const PROFILE_ID = /^sb-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const DOMAINS = new Set(['cultura.cdmx.gob.mx', 'cartelera.cdmx.gob.mx', 'data.cultura.cdmx.gob.mx', 'gob.mx', 'sic.gob.mx', 'lospinos.cultura.gob.mx', 'cenart.gob.mx', 'mexicoescultura.com']);
const CATEGORIES = new Map(categories.filter(({ slug }) => slug !== 'todos').map(({ slug, label }) => [slug, label]));
export const normalizeCalendarText = (value) => String(value || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function officialSourceUrl(value) {
  if (typeof value !== 'string') return '';
  try {
    const url = new URL(value);
    const host = url.hostname.replace(/^www\./, '');
    if (url.protocol !== 'https:' || url.port || url.username || url.password || !DOMAINS.has(host)) return '';
    if (host === 'gob.mx' && !/^\/cultura(?:\/|$)/.test(url.pathname)) return '';
    return url.href;
  } catch { return ''; }
}

const civilDay = (value) => typeof value === 'string' && Boolean(cityDateTimeToInstant(value, '12:00'));
const period = (occurrence) => occurrence && cityDateTimeToInstant(occurrence.day, occurrence.time);
const end = (occurrence) => occurrence?.endTime ? cityDateTimeToInstant(occurrence.endDay || occurrence.day, occurrence.endTime) : null;
const string = (value, max = 160) => typeof value === 'string' && value.trim() === value && value.length > 0 && value.length <= max && !/[<>\x00-\x1f\x7f]/.test(value);
const obj = (value) => value && typeof value === 'object' && !Array.isArray(value);
const only = (o, names) => Object.keys(o).every((key) => names.includes(key));
const validSlug = (v) => string(v, 64) && SLUG.test(v);
const approvedCategories = (v) => Array.isArray(v) && v.length <= 4 && v.every((slug) => CATEGORIES.has(slug)) && new Set(v).size === v.length;
const PUBLIC = { isDemo: false, contentStatus: 'published', source: OFFICIAL_SOURCE };

export function validateOfficialCalendar(value) {
  const errors = [];
  const expect = (condition, where, message) => { if (!condition) errors.push(where + ': ' + message); };
  if (!obj(value) || value.version !== 1 || value.timeZone !== EVENT_TIME_ZONE || !obj(value.sources)
    || !Array.isArray(value.venues) || !Array.isArray(value.events) || !only(value, ['version', 'timeZone', 'sources', 'venues', 'events'])) return ['Encabezado o formato de agenda inválido.'];
  for (const [key, source] of Object.entries(value.sources)) {
    const where = 'fuente ' + key;
    if (!obj(source)) { errors.push(where + ': debe ser un objeto'); continue; }
    expect(validSlug(key) && officialSourceUrl(source.url), where, 'requiere ID y URL oficial HTTPS');
    expect(string(source.credit, 180) && civilDay(source.reviewedOn), where, 'requiere crédito y día de consulta');
    expect(only(source, ['url', 'credit', 'reviewedOn']), where, 'campo desconocido');
  }
  const hasSource = (key) => typeof key === 'string' && Object.hasOwn(value.sources, key);
  const venueIds = new Set(), aliases = new Map(), accountIds = new Set();
  for (const venue of value.venues) {
    if (!obj(venue)) { errors.push('sede: debe ser un objeto'); continue; }
    const where = 'sede ' + venue.key;
    expect(validSlug(venue.key) && !venueIds.has(venue.key), where, 'ID único requerido');
    venueIds.add(venue.key);
    expect(string(venue.name) && string(venue.zone, 60) && string(venue.address, 220), where, 'nombre, alcaldía y dirección verificados');
    expect(venue.identityStatus === 'verified' && hasSource(venue.source), where, 'identidad revisada y fuente requeridas');
    expect(approvedCategories(venue.categories), where, 'categorías inválidas');
    expect(venue.coordinates == null || (Array.isArray(venue.coordinates) && venue.coordinates.length === 2 && venue.coordinates.every(Number.isFinite)
      && venue.coordinates[0] >= -99.4 && venue.coordinates[0] <= -98.9 && venue.coordinates[1] >= 19 && venue.coordinates[1] <= 19.65), where, 'coordenadas CDMX [longitud, latitud] inválidas');
    expect(venue.aliases == null || (Array.isArray(venue.aliases) && venue.aliases.length <= 6 && venue.aliases.every((name) => string(name))), where, 'alias inválido');
    if (venue.communityProfileId != null) {
      expect(PROFILE_ID.test(venue.communityProfileId) && !accountIds.has(venue.communityProfileId), where, 'cuenta comunitaria inválida o repetida');
      accountIds.add(venue.communityProfileId);
    }
    for (const name of [venue.name, ...(Array.isArray(venue.aliases) ? venue.aliases : [])]) {
      const key = normalizeCalendarText(name);
      expect(key && (!aliases.has(key) || aliases.get(key) === venue.key), where, 'nombre o alias ambiguo');
      aliases.set(key, venue.key);
    }
    expect(only(venue, ['key', 'name', 'zone', 'address', 'source', 'identityStatus', 'aliases', 'categories', 'coordinates', 'communityProfileId']), where, 'campo desconocido');
  }
  const eventIds = new Set(), occurrenceKeys = new Set();
  for (const event of value.events) {
    if (!obj(event)) { errors.push('evento: debe ser un objeto'); continue; }
    const where = 'evento ' + event.key;
    expect(validSlug(event.key) && !eventIds.has(event.key), where, 'ID único requerido');
    eventIds.add(event.key);
    expect(event.status === 'approved' && hasSource(event.source), where, 'aprobación editorial y fuente requeridas');
    expect(typeof event.venue === 'string' && venueIds.has(event.venue), where, 'la sede exacta debe estar verificada');
    expect(string(event.title, 140) && string(event.summary, 320) && approvedCategories(event.categories), where, 'título, resumen propio y categorías requeridos');
    expect(event.room == null || string(event.room, 100), where, 'sala inválida');
    expect(event.price == null || string(event.price, 80), where, 'precio inválido');
    if (!Array.isArray(event.occurrences) || event.occurrences.length === 0 || event.occurrences.length > 90) errors.push(where + ': requiere de 1 a 90 funciones verificadas');
    else for (const o of event.occurrences) {
      if (!obj(o)) { errors.push(where + ': fecha inválida'); continue; }
      const startAt = period(o), endAt = end(o);
      expect(Boolean(startAt), where, 'fecha y hora civil de CDMX inválidas');
      expect(o.endTime == null ? o.endDay == null : Boolean(startAt && endAt && endAt > startAt && (!o.endDay || o.endDay === o.day || o.endDay === shiftCityDay(o.day, 1))), where, 'hora de fin inválida; registra días de festival como funciones separadas');
      expect(only(o, ['day', 'time', 'endDay', 'endTime']), where, 'campo de fecha desconocido');
      const key = [normalizeCalendarText(event.title), event.venue, startAt?.toISOString()].join('|');
      expect(!occurrenceKeys.has(key), where, 'función duplicada para el mismo título, sede y hora');
      occurrenceKeys.add(key);
    }
    expect(only(event, ['key', 'status', 'title', 'summary', 'source', 'venue', 'room', 'price', 'categories', 'occurrences']), where, 'campo desconocido');
  }
  return errors;
}

const dateFormatter = new Intl.DateTimeFormat('es-MX', { weekday: 'short', day: 'numeric', month: 'long', timeZone: EVENT_TIME_ZONE });
const timeFormatter = new Intl.DateTimeFormat('es-MX', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: EVENT_TIME_ZONE });
const sourceInfo = (s) => ({ sourceUrl: officialSourceUrl(s.url), sourceCredit: s.credit, sourceReviewedOn: s.reviewedOn });

export function calendarPresentation(value, communityVenues = [], now = new Date()) {
  if (validateOfficialCalendar(value).length) return { venues: [], guide: [], events: [], active: [] };
  const today = cityDay(now);
  const isReviewed = (source) => source.reviewedOn <= today;
  const seats = new Map(value.venues.filter((v) => isReviewed(value.sources[v.source])).map((v) => {
    const community = communityVenues.find((p) => p.id === v.communityProfileId && p.source === 'comunidad' && p.contentStatus === 'published' && p.isDemo === false);
    return [v.key, { editorial: v, community, item: {
      ...PUBLIC, ...sourceInfo(value.sources[v.source]), id: 'guia-' + v.key, slug: 'guia-' + v.key,
      name: v.name, address: v.address, zone: v.zone, aliases: v.aliases || [], description: 'Ficha informativa reunida por Cuicoyan a partir de una fuente externa.',
      categorySlugs: v.categories, categories: v.categories.map((c) => CATEGORIES.get(c)), coordinates: v.coordinates || null, mapVisible: Boolean(v.coordinates),
      communityVenueSlug: community?.slug || '',
    } }];
  }));
  const venues = [...seats.values()].filter(({ community }) => !community).map(({ item }) => item);
  const events = value.events.flatMap((e) => {
    const venue = seats.get(e.venue), source = value.sources[e.source];
    if (!venue || !isReviewed(source)) return [];
    return e.occurrences.map((o) => {
      const startsAt = period(o), endsAt = end(o), past = endsAt ? endsAt <= now : o.day < today;
      const needsReview = today > shiftCityDay(source.reviewedOn, 14);
      const place = venue.community || venue.item;
      const slotSlug = 'oficial-' + e.key + '-' + o.day + '-' + o.time.replace(':', '');
      return {
        ...PUBLIC, ...sourceInfo(source), slug: slotSlug, id: slotSlug, title: e.title, description: e.summary,
        venueName: venue.editorial.name, venueId: place.id, venueZone: venue.editorial.zone, venue,
        venueAddress: venue.editorial.address, venueAliases: venue.editorial.aliases || [], venueRoom: e.room || '',
        artistIds: [], categorySlugs: e.categories, startsAt: startsAt.toISOString(), endsAt: endsAt?.toISOString(),
        dateLabel: dateFormatter.format(startsAt) + ' · ' + timeFormatter.format(startsAt),
        scheduleText: endsAt ? timeFormatter.format(startsAt) + '–' + timeFormatter.format(endsAt) + (o.endDay && o.endDay !== o.day ? ' del día siguiente' : '') : timeFormatter.format(startsAt),
        priceLabel: e.price || 'Consulta la fuente', past, needsReview,
      };
    });
  }).map(({ venue, ...item }) => ({ ...item, venue: venue.community || venue.item }));
  return { venues, guide: [...seats.values()].map(({ item }) => item), events, active: events.filter((e) => !e.past && !e.needsReview) };
}

export const officialCalendar = (communityVenues, now) => calendarPresentation(calendar, communityVenues, now);

function sameVenue(a, b) {
  return (a.venueId && b.venueId && a.venueId === b.venueId) || [b.venueName, ...b.venueAliases].some((name) => {
    const left = normalizeCalendarText(a.venueName);
    return left && left === normalizeCalendarText(name) && (!a.venueZone || a.venueZone === 'CDMX' || normalizeCalendarText(a.venueZone) === normalizeCalendarText(b.venueZone));
  });
}

export function mergeCalendarListings(community, official) {
  const found = new Map();
  const retained = official.filter((outside) => {
    const same = community.find((current) => current.source === 'comunidad' && !current.cancelled
      && normalizeCalendarText(current.title) === normalizeCalendarText(outside.title) && sameVenue(current, outside)
      && Math.abs(Date.parse(current.startsAt) - Date.parse(outside.startsAt)) <= 15 * 60000);
    if (same) found.set(same.id, sourceInfo({ url: outside.sourceUrl, credit: outside.sourceCredit, reviewedOn: outside.sourceReviewedOn }));
    return !same;
  });
  return [...community.map((item) => found.has(item.id) ? { ...item, officialReference: found.get(item.id) } : item), ...retained]
    .sort((a, b) => (Date.parse(a.startsAt) || Infinity) - (Date.parse(b.startsAt) || Infinity));
}
