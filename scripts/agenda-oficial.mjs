import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import calendar from '../frontend/src/data/official-calendar.json' with { type: 'json' };
import { officialSourceUrl, validateOfficialCalendar } from '../frontend/src/services/official-calendar.js';

function candidatesFromJson(data) {
  const candidates = [];
  const walk = (node) => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== 'object') return;
    if ([node['@type']].flat().some((type) => typeof type === 'string' && /Event$/.test(type))) {
      candidates.push({
        title: typeof node.name === 'string' ? node.name : '',
        location: [node.location].flat().filter(Boolean).map((loc) => typeof loc === 'string' ? loc : loc.name || '').join(' / '),
        start: node.startDate || null, end: node.endDate || null, status: node.eventStatus || null,
        recurrence: node.eventSchedule ? 'Revisar el calendario de funciones.' : null,
        original: officialSourceUrl(node.url) || null,
      });
    }
    Object.values(node).forEach(walk);
  };
  walk(data);
  return candidates;
}

function candidatesFromCalendar(text) {
  const matches = text.replace(/\r?\n[ \t]/g, '').matchAll(/^BEGIN:VEVENT\r?\n([\s\S]*?)^END:VEVENT\r?$/gm);
  const unescape = (text) => text.replace(/\\([,;\\])/g, '$1').replace(/\\n/gi, ' ');
  return [...matches].map(([, body]) => {
    const data = {};
    for (const line of body.split(/\r?\n/)) {
      const colon = line.indexOf(':');
      if (colon < 1) continue;
      const [key, ...parameters] = line.slice(0, colon).split(';');
      const value = unescape(line.slice(colon + 1));
      if (!Object.hasOwn(data, key)) data[key] = { value, parameters };
    }
    return {
      title: data.SUMMARY?.value || '', location: data.LOCATION?.value || '',
      start: data.DTSTART || null, end: data.DTEND || null, status: data.STATUS?.value || null,
      recurrence: data.RRULE?.value || data.RDATE?.value || data.DURATION?.value || null,
      original: officialSourceUrl(data.URL?.value) || null,
    };
  });
}

export function extractCandidates(text, sourceUrl) {
  const source = officialSourceUrl(sourceUrl);
  if (!source) throw new Error('Indica la URL HTTPS de la fuente oficial admitida.');
  if (Buffer.byteLength(text, 'utf8') > 10 * 1024 * 1024) throw new Error('El archivo local supera 10 MB.');
  const content = text.trimStart();
  let candidates = [];
  if (/^BEGIN:VCALENDAR/i.test(content)) candidates = candidatesFromCalendar(content);
  else if (/^[{[]/.test(content)) candidates = candidatesFromJson(JSON.parse(content));
  else {
    const blocks = content.matchAll(/<script\b[^>]*\btype\s*=\s*['"]application\/ld\+json(?:;[^'"]*)?['"][^>]*>([\s\S]*?)<\/script>/gi);
    for (const [, json] of blocks) {
      try { candidates.push(...candidatesFromJson(JSON.parse(json))); } catch { /* Hay sitios con bloques JSON-LD no válidos. */ }
    }
  }
  return { source, publishable: false, candidates: candidates.map((candidate) => ({
    ...candidate, review: 'pendiente', venue: null, note: 'Confirma fecha, zona horaria, función, precio, recinto y crédito antes de publicar.',
  })) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [mode, file, url] = process.argv.slice(2);
    if (mode === '--validar') {
      const errors = validateOfficialCalendar(file ? JSON.parse(await readFile(file, 'utf8')) : calendar);
      if (errors.length) throw new Error(errors.join('\n'));
      console.log('Agenda oficial validada.');
    } else if (mode === '--extraer' && file && url) {
      const input = await readFile(file, 'utf8');
      const result = extractCandidates(input, url);
      if (!result.candidates.length) console.error('Sin eventos en iCal o JSON-LD; registra los datos de la fuente manualmente y revisa el recinto.');
      console.log(JSON.stringify(result, null, 2));
    } else throw new Error('Usa --validar [agenda.json] o --extraer archivo [URL oficial]. La salida son candidatos sin publicar.');
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
