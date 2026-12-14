import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CALENDAR_KEY, getCalendar, setCalendar, resolveCalendarRows } from '../frontend/src/services/my-calendar.service.js';

const at = new Date('2026-12-20T12:00:00Z');
const official = { slug: 'cartelera-jot-dog', title: 'Jot Dog', startsAt: '2026-12-21T01:55:00Z', venueName: 'Zócalo', source: 'cartelera-cdmx', contentStatus: 'approved', isDemo: false };
const memory = () => {
  const kv = new Map();
  return { getItem: (key) => kv.get(key), setItem: (key, value) => kv.set(key, value) };
};

test('guarda evento Cartelera sin tocar favoritos y rechaza registrar asistencia en el futuro', () => {
  const storage = memory();
  storage.setItem('cuicoyan:v1:favorites', 'test');
  assert.equal(setCalendar(official, 'attended', { storage, now: at }).ok, false);
  assert.equal(setCalendar(official, 'planned', { storage, now: at }).ok, true);
  assert.equal(getCalendar(storage)[0].status, 'planned');
  assert.equal(storage.getItem('cuicoyan:v1:favorites'), 'test');
});
test('al pasar su fecha, el plan no cambia sin acción y la copia sigue disponible', () => {
  const storage = memory();
  setCalendar(official, 'planned', { storage, now: at });
  const now = new Date('2026-12-22T03:00:00Z');
  const [past] = resolveCalendarRows(getCalendar(storage), () => null, now);
  assert.equal(past.past, true);
  assert.equal(past.available, false);
  assert.equal(past.status, 'planned');
  assert.equal(setCalendar(past, 'attended', { storage, now }).ok, true);
  assert.equal(getCalendar(storage)[0].status, 'attended');
  assert.equal(setCalendar(past, null, { storage, now }).ok, true);
  assert.deepEqual(getCalendar(storage), []);
});
test('usa la fecha vigente si el organizador cambió el plan y no inventa asistencias', () => {
  const storage = memory();
  setCalendar(official, 'planned', { storage, now: at });
  const changed = { ...official, startsAt: '2027-01-01T03:00:00Z', cancelled: true };
  const [latest] = resolveCalendarRows(getCalendar(storage), () => changed, at);
  assert.equal(latest.startsAt, changed.startsAt.replace('00Z','00.000Z'));
  assert.equal(latest.cancelled, true);
  assert.equal(latest.status, 'planned');
  assert.equal(setCalendar(latest, 'attended', { storage, now: new Date('2027-02-01') }).ok, false);
});
test('rechaza demostraciones, datos corruptos y almacenamiento no disponible', () => {
  const storage = memory();
  storage.setItem(CALENDAR_KEY, '{mal');
  assert.deepEqual(getCalendar(storage), []);
  assert.equal(setCalendar({ ...official, isDemo: true }, 'planned', { storage, now: at }).ok, false);
  assert.equal(setCalendar(official, 'planned', { storage: null, now: at }).ok, false);
});
