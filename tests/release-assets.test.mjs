import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { normalizeSiteBase, releaseRevision, stampPage } from '../scripts/release-assets.mjs';
import { routes, routeForPath } from '../frontend/src/config/routes.js';

test('release id changes when only a transitive agenda dataset or deployment config changes', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'cuicoyan-revision-'));
  try {
    const src = path.join(dir, 'src');
    await mkdir(src);
    await writeFile(path.join(src, 'main.js'), "import './events.json' with { type: 'json' };");
    const data = path.join(src, 'events.json');
    await writeFile(data, '{"events":6}');
    const old = await releaseRevision(dir, { site: '/cuicoyan-beta/', agendaOnly: true });
    assert.equal(old, await releaseRevision(dir, { site: '/cuicoyan-beta/', agendaOnly: true }));
    await writeFile(data, '{"events":8}');
    const changed = await releaseRevision(dir, { site: '/cuicoyan-beta/', agendaOnly: true });
    assert.notEqual(changed, old);
    assert.notEqual(changed, await releaseRevision(dir, { site: '/', agendaOnly: true }));
    assert.notEqual(changed, await releaseRevision(dir, { site: '/cuicoyan-beta/', agendaOnly: false }));
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('all page depths use a same-origin bootstrap without relaxing an existing CSP', async () => {
  const revision = 'aaaaaaaaaaaaaaaaaaaa';
  const base = normalizeSiteBase('/cuicoyan-beta/');
  assert.equal(normalizeSiteBase('/cuicoyan-beta'), base);
  assert.equal(normalizeSiteBase('/'), '/');
  assert.throws(() => normalizeSiteBase('//example.org/'));
  assert.throws(() => normalizeSiteBase('/../'));
  for (const source of ['inicio/inicio', 'admin/admin', 'foros/foro-alicia/foro-alicia', 'cartelera-cdmx/cartelera-cdmx']) {
    const html = await readFile(new URL('../frontend/src/pages/' + source + '.html', import.meta.url), 'utf8');
    const stamped = stampPage(html, { base, revision, builtAt: 1780000000000 });
    assert.match(stamped, /src="\/cuicoyan-beta\/public\/release-loader\.js\?v=[a-f]{20}"/);
    assert.match(stamped, /data-base="\/cuicoyan-beta\/" data-release="[a-f]{20}"/);
    assert.equal(stamped.includes('/src/main.js'), false);
    assert.equal(stamped.includes('/public/config.js'), false);
    const csp = (s) => s.match(/<meta[^>]*Content-Security-Policy[^>]*>/i)?.[0];
    assert.equal(csp(stamped), csp(html));
  }
});

test('Cartelera has a new static entry; the previous events path still resolves to the events application', () => {
  assert.equal(routeForPath(routes.carteleraCdmx), 'cartelera-cdmx');
  assert.equal(routeForPath(routes.eventos, '?fuente=cartelera-cdmx'), 'eventos');
});
