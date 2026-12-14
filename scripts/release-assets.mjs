import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

export function normalizeSiteBase(input) {
  const base = String(input).trim().split('/').filter(Boolean);
  if (!/^\/(?!\/)/.test(input) || base.some((segment) => !/^[a-z0-9_-][a-z0-9_.-]*$/i.test(segment))) {
    throw new Error('VITE_BASE_URL debe ser una ruta absoluta del mismo sitio, por ejemplo /cuicoyan-beta/.');
  }
  return base.length ? '/' + base.join('/') + '/' : '/';
}

export async function releaseRevision(source, settings) {
  const hash = createHash('sha256').update(JSON.stringify(settings)).update('\0');
  async function walk(directory) {
    const entries = await readdir(directory, { withFileTypes: true });
    for (const entry of entries.sort((a, b) => (a.name > b.name ? 1 : -1))) {
      if (['node_modules', '.DS_Store', 'dist'].includes(entry.name)) continue;
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) await walk(file);
      else if (entry.isFile()) {
        const body = await readFile(file);
        hash.update(path.relative(source, file).split(path.sep).join('/')).update('\0');
        hash.update(String(body.length)).update('\0').update(body);
      }
    }
  }
  await walk(source);
  return hash.digest('hex').slice(0, 20);
}

export function stampPage(html, { base, revision, builtAt, agendaOnly }) {
  const config = /<script\s+src="[^"]*\/public\/config\.js"><\/script>/;
  const module = /<script\s+type="module"\s+src="[^"]*\/src\/main\.js"><\/script>/;
  if (!html.match(config) || !html.match(module)) throw new Error('La página no contiene la entrada HTML esperada de Cuicoyan.');
  const asset = base + 'r/' + revision + '/public/';
  const icons = ['tab.ico', 'tab-32.png', 'tab-64.png', 'apple-touch-icon.png'];
  const bootstrap = '<script defer src="' + base + 'public/release-loader.js?v=' + revision + '" data-base="' + base +
    '" data-release="' + revision + '" data-agenda="' + Boolean(agendaOnly) + '" data-built-at="' + builtAt + '"></script>';
  const content = html.replace(config, '').replace(module, bootstrap)
    .replace(/\b(href|src)="(?:\.\.\/|\.\/)+public\/([^"]+)"/g, (_, name, target) => name + '="' + asset + target + '"');
  if (content.includes('rel="icon"')) return content;
  return content.replace('</head>',
    '<link rel="icon" href="' + asset + icons[0] + '" sizes="16x16 32x32 48x48">' +
    '<link rel="icon" type="image/png" sizes="32x32" href="' + asset + icons[1] + '">' +
    '<link rel="icon" type="image/png" sizes="64x64" href="' + asset + icons[2] + '">' +
    '<link rel="apple-touch-icon" href="' + asset + icons[3] + '"></head>');
}
