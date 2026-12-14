import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cityDay, cityDateTimeToInstant, matchesCityDate, isFreeEvent } from '../frontend/src/utils/cdmx-calendar.js';
import { searchItems } from '../frontend/src/services/search.service.js';
import { isPublicListing } from '../frontend/src/config/public-release.js';

const sunday = ['2026-12-14T00:00:00Z', '2026-12-14T01:30:00Z'];
test('the CDMX weekend keeps Sunday evening, even when it is Monday UTC', () => {
  for (const now of ['2026-12-11T16:00:00Z','2026-12-12T16:00:00Z','2026-12-13T18:00:00Z','2026-12-14T05:59:59Z']) {
    for (const event of sunday) assert.equal(matchesCityDate(event, 'weekend', now), true);
  }
  assert.equal(matchesCityDate(sunday[1], 'weekend', '2026-12-14T06:00:00Z'), false);
  assert.equal(matchesCityDate('2026-12-14T06:00:00Z', 'weekend', '2026-12-13T18:00:00Z'), false);
});

test('today and month use local boundaries and reject invalid scheduled events', () => {
  assert.equal(cityDay(sunday[1]), '2026-12-13');
  assert.equal(matchesCityDate(sunday[1], 'today', '2026-12-13T22:00:00Z'), true);
  assert.equal(matchesCityDate('2027-01-01T05:59:59Z', 'month', '2026-12-31T18:00:00Z'), true);
  assert.equal(matchesCityDate('2027-01-01T06:00:00Z', 'month', '2026-12-31T18:00:00Z'), false);
  for (const invalid of ['', null, 'no-date']) assert.equal(matchesCityDate(invalid, 'today', sunday[1]), false);
});

test('the editor converts CDMX civil time without using the device timezone', () => {
  assert.equal(cityDateTimeToInstant('2026-12-13', '19:30').toISOString(), '2026-12-14T01:30:00.000Z');
  assert.equal(cityDateTimeToInstant('2026-02-30', '19:30'), null);
  assert.equal(cityDateTimeToInstant('2026-12-13', '24:30'), null);
});

test('public browse gates private status, unlabeled rows and demo content', () => {
  assert.equal(isPublicListing({ contentStatus: 'published', isDemo: false }), true);
  assert.equal(isPublicListing({ contentStatus: 'approved', isDemo: false }), true);
  for (const item of [{}, { contentStatus: 'demo', isDemo: true }, { contentStatus: 'pending', isDemo: false }, { contentStatus: 'hidden', isDemo: false }, { contentStatus: 'approved' }]) {
    assert.equal(isPublicListing(item), false);
  }
});

test('the free and weekend filters work without fixture-only tags', () => {
  const free = { title: 'Concierto', startsAt: sunday[0], priceLabel: 'Entrada libre', intentions: [] };
  const paid = { title: 'Obra', startsAt: sunday[1], priceLabel: '$120', intentions: [] };
  assert.deepEqual(searchItems([free, paid, { name: 'Foro' }], { intencion: 'libre' }), [free]);
  assert.deepEqual(searchItems([free, paid, { name: 'Foro' }], { intencion: 'fin-de-semana' }, [], '2026-12-13T18:00:00Z'), [free, paid]);
  assert.equal(isFreeEvent({ priceLabel: 'Por confirmar' }), false);
  assert.equal(isFreeEvent({ priceLabel: 'Gratis con consumo' }), false);
});

import { detailSlug } from '../frontend/src/config/routes.js';
test('direct links resolve the same slug with a slash or index.html', () => {
  for (const path of ['/cuicoyan-beta/eventos/prueba','/cuicoyan-beta/eventos/prueba/','/cuicoyan-beta/eventos/prueba/index.html']) {
    assert.equal(detailSlug(path), 'prueba');
  }
});

import { agendaOnly, isPilotRoute, openMode } from '../frontend/src/config/edition.js';
test('public edition is opt-out only for a deliberately generated pilot artifact', () => {
  assert.equal(agendaOnly, true);
  for (const candidate of [undefined, '', 'agenda', 'true', 'PILOT']) assert.equal(openMode(candidate), 'agenda');
  assert.equal(openMode('pilot'), 'pilot');
  for (const account of ['cuenta','perfil','unete','creadores','invitacion','admin','comunidad']) assert.equal(isPilotRoute(account), true);
  for (const content of ['home','eventos','evento-detalle','mapa','artista-detalle','foro-detalle','privacidad','favoritos']) assert.equal(isPilotRoute(content), false);
});
