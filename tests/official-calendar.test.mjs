import test from 'node:test';
import assert from 'node:assert/strict';
import catalogue from '../frontend/src/data/official-calendar.json' with { type: 'json' };
import { validateOfficialCalendar, calendarPresentation, officialSourceUrl, mergeCalendarListings, carteleraEventUrl } from '../frontend/src/services/official-calendar.js';
import { routes, routeForPath, detailSlug } from '../frontend/src/config/routes.js';
import { searchItems } from '../frontend/src/services/search.service.js';
import { extractCandidates } from '../scripts/agenda-oficial.mjs';

const now = new Date('2026-12-15T03:00Z'); // Todavía es 14 en CDMX.
test('published catalogue confirms eight reviewed CDMX occurrences and three exact venues', () => {
  assert.deepEqual(validateOfficialCalendar(catalogue), []);
  const agenda = calendarPresentation(catalogue, [], now);
  assert.equal(agenda.active.length, 8);
  assert.equal(agenda.venues.length, 3);
  const posadas = agenda.active.filter((event) => event.venueId === 'guia-complejo-los-pinos');
  assert.equal(posadas.length, 3);
  assert.equal(posadas[0].startsAt, '2026-12-18T16:00:00.000Z');
  assert.equal(posadas[0].endsAt, '2026-12-19T01:00:00.000Z');
  const raymix = agenda.active.find((event) => event.title === 'Raymix');
  assert.equal(raymix.startsAt, '2026-12-23T01:25:00.000Z');
  assert.equal(raymix.endsAt, undefined);
  const afterFriday = calendarPresentation(catalogue, [], new Date('2026-12-19T01:10Z'));
  assert.equal(afterFriday.active.some((event) => event.id === posadas[0].id), false);
  assert.equal(afterFriday.events.some((event) => event.id === posadas[0].id && event.past), true);
});

test('robots, unknown venue, invalid civil clock and duplicate dates fail closed', () => {
  assert.equal(officialSourceUrl('https://cenart.gob.mx.user-example.org/evento'), '');
  assert.equal(officialSourceUrl('http://www.cultura.cdmx.gob.mx/anuncio'), '');
  const invalid = structuredClone(catalogue);
  invalid.events[0].venue = 'sin-verificar';
  invalid.events[0].occurrences.push({ day: '2026-02-30', time: '10:00' });
  invalid.events[0].occurrences.push(invalid.events[0].occurrences[0]);
  assert.match(validateOfficialCalendar(invalid).join(' '), /sede exacta.*fecha y hora.*duplicada/);
  assert.equal(calendarPresentation(invalid, [], now).active.length, 0);
});

test('stale sources are not listed but detail links retain the archive', () => {
  const older = structuredClone(catalogue);
  older.sources['posadas-bosque'].reviewedOn = '2026-11-30';
  const first = calendarPresentation(older, [], new Date('2026-12-18T11:01Z'));
  assert.equal(first.active.some((event) => event.title === 'Posadas en el Bosque'), false);
  assert.equal(first.events.some((event) => event.title === 'Posadas en el Bosque' && event.needsReview), true);
});

test('only exact venue ownership mappings and near-identical community duplicates merge', () => {
  const set = structuredClone(catalogue);
  const sb = 'sb-00000000-0000-4000-8000-000000000001';
  set.venues.find((venue) => venue.key === 'zocalo').communityProfileId = sb;
  const communityVenue = { id: sb, slug: 'recinto-verificado', source: 'comunidad', isDemo: false, contentStatus: 'published' };
  const agenda = calendarPresentation(set, [communityVenue], now);
  assert.equal(agenda.venues.length, 2);
  const ray = agenda.active.find((event) => event.title === 'Raymix');
  assert.equal(ray.venueId, sb);
  assert.equal(agenda.guide.find((venue) => venue.slug === 'guia-zocalo').communityVenueSlug, communityVenue.slug);
  const other = { id: 'c1', title: 'RAYMIX', venueName: 'Plaza de la Constitución', venueZone: 'Cuauhtémoc', source: 'comunidad', startsAt: ray.startsAt };
  const result = mergeCalendarListings([other, { ...other, id: 'c2', venueName: 'Otra sede' }], agenda.active);
  assert.equal(result.length, 9);
  assert.equal(result.find((event) => event.id === 'c1').officialReference.sourceUrl, ray.sourceUrl);
  assert.equal(result.find((event) => event.id === 'c2').officialReference, undefined);
});

test('shareable links use the static events and venues entry points', () => {
  const official = 'oficial-raymix-luces-2026-2026-12-22-1925';
  const event = new URL(routes.evento(official), 'https://example.org');
  const venue = new URL(routes.foro('guia-zocalo'), 'https://example.org');
  assert.equal(routeForPath(event.pathname, event.search), 'evento-detalle');
  assert.equal(detailSlug(event.pathname, event.search), official);
  assert.equal(routeForPath(venue.pathname, venue.search), 'foro-detalle');
  assert.equal(detailSlug(venue.pathname, venue.search), 'guia-zocalo');
  assert.equal(routeForPath(venue.pathname, '?foro=https://example.org'), 'foros');
});

test('offline iCal candidates preserve timezone and recurrence without scheduling or mapping them', () => {
  const result = extractCandidates('BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nSUMMARY:Concierto en la ciudad\r\nDTSTART;TZID=America/Mexico_City:20261218T193000\r\nLOCATION:Sede con nombre ambiguo\r\nRRULE:FREQ=WEEKLY\r\nEND:VEVENT\r\nEND:VCALENDAR', 'https://cenart.gob.mx/eventos/concierto/');
  assert.equal(result.publishable, false);
  assert.equal(result.candidates.length, 1);
  assert.equal(result.candidates[0].venue, null);
  assert.equal(result.candidates[0].start.parameters[0], 'TZID=America/Mexico_City');
  assert.equal(result.candidates[0].recurrence, 'FREQ=WEEKLY');
});

test('JSON-LD candidates from downloaded HTML never trust suggested source redirects or mark records published', () => {
  const html = '<script type="application/ld+json">{"@graph":[{"@type":"MusicEvent","name":"Música","url":"https://example.org","startDate":"2026-12-20T18:00-06:00"}]}</script>';
  const extracted = extractCandidates(html, 'https://cartelera.cdmx.gob.mx/evento/');
  assert.equal(extracted.candidates[0].review, 'pendiente');
  assert.equal(extracted.candidates[0].original, null);
  assert.throws(() => extractCandidates(html, 'https://example.org'));
});

test('exploration finds the venue and its current events by verified short names', () => {
  const all = calendarPresentation(catalogue, [], now);
  const hits = searchItems([...all.active, ...all.venues], { q: 'cenart' }, all.active, now);
  assert.equal(hits.some(({ id }) => id === 'guia-cenart'), true);
  assert.equal(hits.some(({ title }) => title === 'Corte Sagrado: tijera y trama'), true);
});

test('Cartelera CDMX requires a reviewed individual listing, not just a CDMX event or a self-supplied link', () => {
  const { active } = calendarPresentation(catalogue, [], now);
  const listings = active.filter(carteleraEventUrl);
  assert.equal(listings.length, 2);
  const listing = listings.find((event) => event.startsAt === '2026-12-18T21:00:00.000Z');
  assert.equal(listing.title, 'Luces de Invierno 2026');
  const original = catalogue.sources['cartelera-luces-invierno'].url;
  assert.equal(carteleraEventUrl(listing), original);
  for (const sourceUrl of ['https://cartelera.cdmx.gob.mx/', 'https://cartelera.cdmx.gob.mx/busqueda', 'https://cartelera.cdmx.gob.mx.ejemplo.org/42775/14-12-2026/luces-de-invierno-2026']) {
    assert.equal(carteleraEventUrl({ ...listing, sourceUrl }), '');
  }
  assert.equal(carteleraEventUrl({ ...listing, needsReview: true }), '');
  assert.equal(carteleraEventUrl({ ...listing, cancelled: true }), '');
  assert.equal(carteleraEventUrl({ ...listing, source: 'comunidad' }), '');
  assert.equal(carteleraEventUrl({ ...listing, source: 'comunidad', officialReference: { sourceUrl: original, sourceReviewedOn: '2026-12-14' } }), original);
  assert.equal(carteleraEventUrl({ ...listing, isDemo: true }), '');
  assert.equal(carteleraEventUrl({ ...listing, contentStatus: 'pending' }), '');
  const profile = new URL(routes.carteleraCdmx, 'https://example.org');
  assert.equal(routeForPath(profile.pathname, profile.search), 'cartelera-cdmx');
  assert.equal(routeForPath(routes.eventos, '?fuente=cartelera-cdmx'), 'eventos');
});
