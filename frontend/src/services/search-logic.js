// Búsqueda por parecidos: «fandango» también encuentra huapango, sones huastecos, jarana…
import { normalizeText } from '../utils/normalize-text.js';

const GROUPS = [
  ['Fandango', 'Huapango', 'Sones huastecos', 'Son jarocho', 'Jarana', 'Zapateado', 'Trova', 'Sones'],
  ['Danza', 'Baile', 'Danza folclórica', 'Danza contemporánea', 'Ballet', 'Folklor'],
  ['Música', 'Concierto', 'Cumbia', 'Mariachi', 'Jazz', 'Rock', 'Banda', 'Trova'],
  ['Teatro', 'Obra', 'Títeres', 'Clown', 'Performance', 'Teatro callejero'],
  ['Talleres', 'Taller', 'Curso', 'Clase', 'Laboratorio'],
  ['Artes marciales', 'Kung fu', 'Karate', 'Capoeira', 'Taekwondo', 'Lucha libre'],
  ['Cultura urbana', 'Hip hop', 'Graffiti', 'Skate', 'Breakdance', 'Rap'],
  ['Cine', 'Cineclub', 'Documental', 'Proyección'],
  ['Exposición', 'Galería', 'Pintura', 'Fotografía', 'Arte visual', 'Muestra'],
  ['Poesía', 'Literatura', 'Lectura', 'Cuentacuentos', 'Presentación de libro'],
];
const groups = GROUPS.map((labels) => labels.map((label) => ({ label, norm: normalizeText(label) })));

// ¿«text» se parece a «term»? Igual, o uno contiene al otro (con al menos 3 letras).
const alike = (text, term) => text === term || (text.length >= 3 && (term.includes(text) || (term.length >= 3 && text.includes(term))));
const related = (text) => groups.filter((group) => group.some((entry) => alike(text, entry.norm)));

/** Términos normalizados que buscar: lo escrito más sus parecidos. */
export function expandQuery(q) {
  const text = normalizeText(q);
  if (!text) return [];
  return [...new Set([text, ...related(text).flatMap((group) => group.map((entry) => entry.norm))])];
}

export function matchesQuery(haystack, q) {
  const terms = expandQuery(q);
  if (!terms.length) return true;
  const hay = normalizeText(haystack);
  return terms.some((term) => hay.includes(term));
}

/** Etiquetas parecidas para sugerir al elegir categoría (sin repetir la escrita). */
export function suggestCategories(q, max = 6) {
  const text = normalizeText(q);
  if (!text) return [];
  const seen = new Set([text]);
  const out = [];
  for (const group of related(text)) for (const entry of group) if (!seen.has(entry.norm)) { seen.add(entry.norm); out.push(entry.label); }
  return out.slice(0, max);
}

/** Texto de lo que publica un perfil: sus eventos (título y categorías) cuentan al buscarlo. */
export function profileEventsText(profile, events = []) {
  const mine = events.filter((event) => (event.artistIds || []).includes(profile.id) || event.venue?.id === profile.id || event.id === profile.nextEventId);
  return mine.map((event) => `${event.title} ${(event.categorySlugs || []).join(' ')}`).join(' ');
}
