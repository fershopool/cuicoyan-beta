import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eventFromRow } from '../frontend/src/services/events-logic.js';
import { getEvents, loadRemoteEvent } from '../frontend/src/services/content.service.js';
import { fetchUpcomingEvents, fetchEventById } from '../frontend/src/services/events.service.js';

const options = { artists: [{ id: 'sb-a' }, { id: 'sb-b' }], venues: [{ id: 'sb-v', name: 'Foro Centro' }], dateLabel: (date) => date };
const row = { id: '123', title: 'Encuentro de huapango', starts_at: '2027-02-20T02:00:00Z', artist_id: 'a', place: 'CDMX', changed_at: '2026-12-14T01:00:00Z' };
test('una sola ficha: organizador, artistas confirmados y foro; nunca créditos pendientes ni duplicados', () => {
  const event = eventFromRow({ ...row, event_credits: [{ artist_id: 'b', accepted: true }, { artist_id: 'b', accepted: true }, { venue_id: 'v', accepted: true }] }, options);
  assert.deepEqual(event.artistIds, ['sb-a', 'sb-b']);
  assert.equal(event.venueName, 'Foro Centro');
  const pending = eventFromRow({ ...row, event_credits: [{ artist_id: 'b', accepted: false }, { venue_id: 'v', accepted: false }] }, options);
  assert.deepEqual(pending.artistIds, ['sb-a']);
  assert.equal(pending.venueName, 'CDMX');
});
test('cancelar o mover la hora no cambia la URL ni la identidad', () => {
  const event = eventFromRow(row, options);
  const cancelled = eventFromRow({ ...row, starts_at: '2027-02-22T03:00:00Z', cancelled: true }, options);
  assert.equal(cancelled.slug, event.slug);
  assert.equal(cancelled.id, event.id);
  assert.equal(cancelled.cancelled, true);
  assert.equal(event.cancelled, false);
  assert.equal(event.changedAt, row.changed_at);
});
test('un crédito no sustituye la aprobación del organizador', () => {
  assert.equal(eventFromRow({ ...row, artist_id: 'no-visible', event_credits: [{ venue_id: 'v', accepted: true }] }, options), null);
  const byVenue = eventFromRow({ ...row, artist_id: null, venue_id: 'v', event_credits: [{ artist_id: 'b', accepted: true }] }, options);
  assert.deepEqual(byVenue.artistIds, ['sb-b']);
});
test('sin backend las fichas remotas no se inventan y la agenda editorial sigue disponible', async () => {
  const id = '00000000-0000-0000-0000-000000000123';
  assert.equal(await fetchEventById(id), null);
  assert.deepEqual((await fetchUpcomingEvents()).rows, []);
  assert.equal(await loadRemoteEvent('evento-' + id), null);
  assert.equal(getEvents().every((entry) => entry.source === 'agenda-oficial' && entry.isDemo === false && entry.sourceUrl.startsWith('https://')), true);
});

import { detailSlug, routeForPath, routes } from '../frontend/src/config/routes.js';
test('la URL compartida usa una página estática, conserva los enlaces anteriores y rechaza parámetros inválidos', () => {
  const slug = 'evento-00000000-0000-4000-8000-000000000123';
  const url = new URL(routes.evento(slug), 'https://example.org');
  assert.equal(url.pathname, routes.eventos);
  assert.equal(routeForPath(url.pathname, url.search), 'evento-detalle');
  assert.equal(detailSlug(url.pathname, url.search), slug);
  assert.equal(detailSlug(url.pathname + slug + '/'), slug);
  assert.equal(routeForPath(url.pathname, '?evento=invalido'), 'eventos');
  assert.equal(routeForPath(url.pathname + 'index.html', url.search), 'evento-detalle');
});

import { hasEventNotice, noticeCount, noticesLabel } from '../frontend/src/services/event-notices.js';
test('el indicador cuenta cambios y cancelaciones no leídos, sin duplicar avisos ni inventar datos', () => {
  const before = '2026-12-14T10:00:00Z', after = '2026-12-14T11:00:00Z';
  const event = (seen_change, changed_at, cancelled = false) => ({ seen_change, events: { changed_at, cancelled } });
  assert.equal(noticeCount([event(before, after), event(before, after, true), event(after, after), { events: null }, event(null, after)]), 2);
  assert.equal(hasEventNotice(event(after, after, true)), false);
  assert.equal(noticeCount([]), 0);
  assert.equal(noticesLabel(0), '');
  assert.equal(noticesLabel(1), '1 aviso sin leer');
  assert.equal(noticesLabel(2), '2 avisos sin leer');
});
