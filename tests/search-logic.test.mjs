import { expandQuery, matchesQuery, suggestCategories, profileEventsText } from '../frontend/src/services/search-logic.js';
import assert from 'node:assert/strict';
import test from 'node:test';

test('fandango encuentra huapango y sones huastecos, sin acentos ni mayúsculas', () => {
  assert.ok(expandQuery('Fandango').includes('huapango'));
  assert.ok(matchesQuery('Gran noche de Sones Huastecos', 'fandango'));
  assert.ok(matchesQuery('Música en vivo', 'concierto'));
  assert.equal(matchesQuery('Taller de pintura', 'fandango'), false);
  assert.equal(matchesQuery('lo que sea', ''), true);
});

test('sugerencias parecidas sin repetir lo escrito', () => {
  const list = suggestCategories('fandango');
  assert.ok(list.includes('Huapango') && list.includes('Sones huastecos'));
  assert.ok(!list.includes('Fandango'));
  assert.deepEqual(suggestCategories('zzzz'), []);
});

test('un perfil se encuentra por la categoría de sus eventos', () => {
  const events = [{ id: 'e1', title: 'Noche de son', categorySlugs: ['fandango'], artistIds: ['a1'] }, { id: 'e2', title: 'Otro', categorySlugs: ['teatro'], artistIds: ['a2'] }];
  assert.ok(matchesQuery(profileEventsText({ id: 'a1' }, events), 'huapango'));
  assert.equal(matchesQuery(profileEventsText({ id: 'a3' }, events), 'huapango'), false);
});
