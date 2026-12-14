import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { followedFilter, postFields, postFromRow, isSocialMediaPath } from '../frontend/src/services/posts-logic.js';
import { groupStories } from '../frontend/src/services/stories-logic.js';
import { routes, routeForPath } from '../frontend/src/config/routes.js';

const ARTIST = '00101010-0000-4000-a000-000000000000';
const POST = '11111111-0000-4000-a000-000000000000';
const EVENT = '22222222-0000-4000-a000-000000000000';
const IMAGE = `${ARTIST}/post/${POST}.webp`;
const event = { id: EVENT, title: 'Fandango', authorArtist: { status: 'published' } };

test('social routes are subpath-aware and links remain on the materialized community page', () => {
  assert.equal(routeForPath(routes.comunidad), 'comunidad');
  assert.equal(routeForPath(`${routes.comunidad}index.html`), 'comunidad');
  assert.equal(routes.publicacion(POST), `${routes.comunidad}?publicacion=${POST}`);
});

test('post content accepts line breaks and emoji; rejects empty and invalid event/file', () => {
  assert.deepEqual(postFields('  Hola\r\nMúsica 🎶\u0000 ', EVENT, IMAGE), { body: 'Hola\nMúsica 🎶', event_id: EVENT, image_path: IMAGE });
  assert.throws(() => postFields('   '));
  assert.throws(() => postFields('🎶'.repeat(2001)));
  assert.throws(() => postFields('Hola', 'other'));
  assert.equal(isSocialMediaPath(`${ARTIST}/post/../../another.webp`), false);
});

test('Following filters only validated profile ids and escapes arbitrary input by discarding it', () => {
  assert.equal(followedFilter(new Set([ARTIST, 'malformed'])), `artist_id.in.(${ARTIST}),venue_id.in.(${ARTIST})`);
  assert.equal(followedFilter(new Set(['not-a-uuid'])), '');
});

test('posts only render with a published cultural author; linked unpublished events are hidden', () => {
  const row = { id: POST, artist_id: ARTIST, artist: { name: 'Daniza', slug: 'daniza', status: 'published' },
    created_at: '2026-12-14T00:00:00Z', updated_at: '2026-12-14T00:01:00Z', image_path: IMAGE, body: 'Hola', event };
  assert.equal(postFromRow(row).event.title, 'Fandango');
  assert.equal(postFromRow(row).edited, true);
  assert.equal(postFromRow({ ...row, artist: { ...row.artist, status: 'draft' } }), null);
  assert.equal(postFromRow({ ...row, event: { ...event, authorArtist: { status: 'draft' } } }).event, null);
  assert.equal(postFromRow(row, new Map([[IMAGE, 'javascript:alert(0)']])).imageUrl, '');
});

test('contextual stories hide expired rows and link only visible events; new media is not a public URL', () => {
  const now = new Date('2026-12-14T00:00:00Z');
  const row = { artist_id: ARTIST, id: POST, image_path: `${ARTIST}/story/${POST}.webp`, caption: 'Ensayo',
    created_at: '2026-12-13T23:00Z', expires_at: '2026-12-14T23:00Z', event };
  const grouped = groupStories([row, { ...row, expires_at: '2026-12-14T00:00:00Z' }], 'artista', () => 'never-called-for-private', now);
  const [story] = grouped.get(`sb-${ARTIST}`);
  assert.equal(grouped.get(`sb-${ARTIST}`).length, 1);
  assert.equal(story.url, '');
  assert.equal(story.event.id, EVENT);
});

test('materialized community includes no staging claims and publishes no secrets in markup', async () => {
  const html = await readFile(new URL('../frontend/src/pages/comunidad/comunidad.html', import.meta.url), 'utf8');
  assert.match(html, /Comunidad · Cuicoyan/);
  assert.doesNotMatch(html, /service_role|demostrativa/);
});
