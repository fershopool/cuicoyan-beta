import { cp, rm, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { openMode } from '../frontend/src/config/edition.js';
import { fileURLToPath } from 'node:url';
import { normalizeSiteBase, releaseRevision, stampPage } from './release-assets.mjs';

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = path.join(web, 'frontend');
const dist = path.join(web, 'dist');
const agendaOnly = openMode(process.env.CUICOYAN_EDITION) === 'agenda';
const baseUrl = normalizeSiteBase(process.env.VITE_BASE_URL || '/cuicoyan-beta/');
const cuicoyanApiUrl = process.env.VITE_CUICOYAN_API_URL || '';
const cuicoyanAllowedOrigins = process.env.VITE_CUICOYAN_ALLOWED_ORIGINS || '';
const idpFailureGraceSeconds = Number(process.env.VITE_IDP_FAILURE_GRACE_SECONDS || 300);
const revision = await releaseRevision(source, {
  agendaOnly, baseUrl, cuicoyanApiUrl, cuicoyanAllowedOrigins, idpFailureGraceSeconds,
  ref: process.env.GITHUB_SHA || '', run: process.env.GITHUB_RUN_ID || '', attempt: process.env.GITHUB_RUN_ATTEMPT || '',
});
const mark = { base: baseUrl, revision, agendaOnly, builtAt: Date.now() };
const release = path.join(dist, 'r', revision);
const copyOptions = { recursive: true, filter: (entry) => !['.DS_Store', 'node_modules', 'dist'].includes(path.basename(entry)) };

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });
await cp(source, dist, copyOptions);
await materializePages(path.join(source, 'src/pages'), dist);
await rm(path.join(dist, 'src/pages'), { recursive: true, force: true });
await writeFile(path.join(dist, 'src/config/site-base.js'), [
  'export const siteBase = ' + JSON.stringify(baseUrl),
  'export const cuicoyanApiUrl = ' + JSON.stringify(cuicoyanApiUrl),
  'export const cuicoyanAllowedOrigins = ' + JSON.stringify(cuicoyanAllowedOrigins),
  'export const idpFailureGraceSeconds = ' + idpFailureGraceSeconds,
  'export const assetRevision = ' + JSON.stringify(revision),
].join(';\n') + ';\n');

await writeFile(path.join(dist, 'src/config/site-edition.js'), `export const agendaOnly = ${agendaOnly};\n`);
if (agendaOnly) {
  await writeFile(path.join(dist, 'public/config.js'), 'window.CUICOYAN_CONFIG = {};\n');
  const policy = "default-src 'self'; connect-src 'self'; script-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; object-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'self'";
  for (const file of await findHtml(dist)) {
    const html = await readFile(file, 'utf8');
    await writeFile(file, html.replace(/<head>/i, `<head><meta http-equiv="Content-Security-Policy" content="${policy}"><meta name="referrer" content="no-referrer">`));
  }
}

// Mantén las rutas anteriores mientras expira el HTML de la beta que aún apunta a /src/main.js.
await mkdir(release, { recursive: true });
await cp(path.join(dist, 'src'), path.join(release, 'src'), copyOptions);
await cp(path.join(dist, 'public'), path.join(release, 'public'), { ...copyOptions, filter: (entry) =>
  copyOptions.filter(entry) && !['config.js', 'release-loader.js'].includes(path.basename(entry)) });
await writeFile(path.join(dist, 'release.json'), JSON.stringify({ revision, agendaOnly, builtAt: mark.builtAt }) + '\n');

// Las rutas profundas usan el mismo arranque absoluto bajo GitHub Pages.
await cp(path.join(dist, 'index.html'), path.join(dist, '404.html'));
await rm(path.join(dist, 'package.json'), { force: true });
await rm(path.join(dist, 'vite.config.js'), { force: true });
console.log('Cuicoyan: salida estática lista en ' + dist);
console.log('Revisión ' + revision + ' · Rutas HTML: ' + (await findHtml(dist)).length);

async function findHtml(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const result = [];
  for (const entry of entries) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) result.push(...await findHtml(file));
    else if (entry.name.endsWith('.html')) result.push(file);
  }
  return result;
}

async function materializePages(pages, destinationRoot) {
  for (const page of await findHtml(pages)) {
    const relative = path.relative(pages, page);
    const pageDirectory = path.dirname(relative);
    const pageName = path.basename(relative, '.html');
    const outputDirectory = pageDirectory === 'inicio' && pageName === 'inicio' ? destinationRoot : path.join(destinationRoot, pageDirectory);
    await mkdir(outputDirectory, { recursive: true });
    const pageHtml = await readFile(page, 'utf8');
    try { await writeFile(path.join(outputDirectory, 'index.html'), stampPage(pageHtml, mark)); }
    catch (error) { throw new Error(relative + ': ' + error.message, { cause: error }); }
  }
}
