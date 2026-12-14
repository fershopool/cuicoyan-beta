import assert from 'node:assert/strict';
import test from 'node:test';
import { readdir, readFile } from 'node:fs/promises';

const m = await import('../frontend/src/services/moderation-logic.js');
const p = await import('../frontend/src/services/profiles-logic.js');
const UUID = '10000000-0000-4000-8000-000000000001';

test('solo se reporta contenido de la comunidad con un id válido', () => {
  assert.deepEqual(m.reportTarget('artista', { id: `sb-${UUID}` }), { itemType: 'artista', itemId: UUID });
  assert.deepEqual(m.reportTarget('evento', { id: `sbe-${UUID}` }), { itemType: 'evento', itemId: UUID });
  assert.deepEqual(m.reportTarget('historia', { id: UUID }), { itemType: 'historia', itemId: UUID });
  assert.equal(m.reportTarget('artista', { id: 'luna-mestiza' }), null, 'contenido editorial');
  assert.equal(m.reportTarget('evento', { id: `sb-${UUID}` }), null, 'un evento usa sbe-');
  assert.equal(m.reportTarget('foro', { id: 'sb-no-es-uuid' }), null);
  assert.equal(m.reportTarget('comentario', { id: `sb-${UUID}` }), null);
});

test('un reporte necesita motivo y, si es «otro», una explicación', () => {
  const base = { itemType: 'foro', itemId: UUID };
  assert.equal(m.validateReport({ ...base, reason: '' }).ok, false);
  assert.equal(m.validateReport({ ...base, reason: 'otro', details: 'corto' }).ok, false);
  assert.equal(m.validateReport({ ...base, reason: 'otro', details: 'Usa el nombre de otro foro' }).ok, true);
  assert.equal(m.validateReport({ ...base, reason: 'spam', details: 'x'.repeat(1001) }).ok, false);
  assert.deepEqual(m.validateReport({ ...base, reason: 'spam', details: '  ' }).value, { item_type: 'foro', item_id: UUID, reason: 'spam', details: '' });
  assert.equal(m.validateReport({ itemType: 'foro', itemId: 'x', reason: 'spam' }).ok, false);
});

test('rechazar o bajar exige nota; aprobar no', () => {
  assert.deepEqual(m.validateReviewNote('published', '  '), { ok: true, note: null });
  assert.equal(m.validateReviewNote('rejected', 'muy corta').ok, false);
  assert.equal(m.validateReviewNote('rejected', 'La foto no es del proyecto').ok, true);
  assert.equal(m.validateReviewNote('published', 'x'.repeat(501)).ok, false);
});

test('la cola de revisión va del envío más antiguo al más nuevo y marca el tipo', () => {
  const rows = [
    { id: 2, venue_id: 'v', submitted_at: '2026-12-14T10:00:00Z' },
    { id: 1, artist_id: 'a', submitted_at: '2026-12-13T10:00:00Z' },
    { id: 3, artist_id: 'b', submitted_at: null },
  ];
  const queue = m.reviewQueue(rows, m.changeKind);
  assert.deepEqual(queue.map((r) => r.id), [1, 2, 3]);
  assert.deepEqual(queue.map((r) => r.kind), ['artista', 'foro', 'artista']);
  assert.equal(m.changeProfileId(rows[0]), 'v');
});

test('borrar la cuenta pide escribir BORRAR', () => {
  assert.equal(m.deletionConfirmed(' borrar '), true);
  assert.equal(m.deletionConfirmed('BORRA'), false);
  assert.equal(m.deletionConfirmed(undefined), false);
});

test('el listado del bucket separa archivos y carpetas e ignora nombres raros', () => {
  const { files, folders } = m.splitListing('uid', [
    { name: 'artist', id: null }, { name: 'a.png', id: 'x' }, { name: '.emptyFolderPlaceholder', id: 'y' }, { name: '../b', id: 'z' }, { name: '', id: 'w' },
  ]);
  assert.deepEqual(files, ['uid/a.png']);
  assert.deepEqual(folders, ['uid/artist']);
  assert.deepEqual(m.chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
});

test('un perfil publicado propone cambios y el editor muestra la propuesta', () => {
  assert.equal(p.editsNeedReview('published'), true);
  assert.equal(p.editsNeedReview('draft'), false);
  assert.equal(p.editsNeedReview('rejected'), false);
  const change = p.changeFromRow({ id: 'c', artist_id: 'a', name: 'Nuevo', data: { bio: 'b' }, avatar_path: 'u/x.png', status: 'rejected', review_note: 'Foto ajena' });
  assert.deepEqual([change.profileId, change.status, change.reviewNote], ['a', 'rejected', 'Foto ajena']);
  const live = { name: 'Viejo', data: { bio: 'a' }, avatarPath: 'u/old.png', coverPath: null };
  assert.deepEqual(p.editableContent(live), { name: 'Viejo', data: { bio: 'a' }, avatarPath: 'u/old.png', coverPath: null });
  assert.deepEqual(p.editableContent({ ...live, pendingChange: change }), { name: 'Nuevo', data: { bio: 'b' }, avatarPath: 'u/x.png', coverPath: null });
  assert.equal(p.changeFromRow(null), null);
});

test('la verificación de migraciones cubre cada archivo de supabase/migrations y solo lee', async () => {
  const dir = new URL('../supabase/migrations/', import.meta.url);
  const check = await readFile(new URL('../supabase/checks/estado_migraciones.sql', import.meta.url), 'utf8');
  for (const file of (await readdir(dir)).filter((name) => name.endsWith('.sql'))) {
    assert.ok(check.includes(`'${file.replace(/\.sql$/, '')}'`), `falta ${file} en la verificación`);
  }
  const code = check.split('\n').filter((line) => !line.trim().startsWith('--')).join('\n');
  assert.doesNotMatch(code, /\b(insert|update|delete|drop|alter|create|grant|revoke|truncate)\b/i);
});

test('ningún servicio vuelve a subir fotos con upsert', async () => {
  const source = await readFile(new URL('../frontend/src/services/profiles-remote.service.js', import.meta.url), 'utf8');
  assert.match(source, /upsert: false/);
  assert.doesNotMatch(source, /upsert: true/);
});
