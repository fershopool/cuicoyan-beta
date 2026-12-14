import { environment } from './environment.js';

const base = (environment.baseUrl || '/').replace(/\/+$/, '');
export function withBase(path) {
  if (!path || path === '#') return path;
  if (path.startsWith('#')) return base ? `${base}/${path}` : `/${path}`;
  if (path.startsWith('http')) return path;
  return `${base}${path.startsWith('/') ? path : `/${path}`}` || '/';
}

export const routes = {
  comunidad: withBase('/comunidad/'), publicacion: (id) => `${withBase('/comunidad/')}?publicacion=${encodeURIComponent(id)}`,
  home: withBase('/'), explorar: withBase('/explorar/'), eventos: withBase('/eventos/'), artistas: withBase('/artistas/'), foros: withBase('/foros/'), mapa: withBase('/mapa/'),
  favoritos: withBase('/favoritos/'), onboarding: withBase('/onboarding/intereses/'), creadores: withBase('/para-creadores/'), unete: withBase('/unete/'),
  convocatorias: withBase('/convocatorias/'), sobre: withBase('/sobre-cuicoyan/'), ayuda: withBase('/ayuda/'), accesibilidad: withBase('/accesibilidad/'),
  privacidad: withBase('/privacidad/'), terminos: withBase('/terminos/'), invitacion: withBase('/invitacion/'), admin: withBase('/admin/'), perfil: withBase('/perfil/'), cuenta: withBase('/cuenta/'), evento: (slug) => /^evento-/i.test(slug) && eventUuid.test(slug.slice(7)) ? withBase('/eventos/') + '?evento=' + slug.slice(7) : withBase(`/eventos/${slug}/`), artista: (slug) => withBase(`/artistas/${slug}/`), foro: (slug) => withBase(`/foros/${slug}/`),
};

// GitHub Pages solo genera /eventos/; el parámetro evita servir 404.html al compartir.
const eventUuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const currentSearch = () => typeof window === 'undefined' ? '' : window.location.search;
function eventSlug(pathname, search) {
  if (!/\/eventos(?:\/index\.html|\/)?$/.test(pathname)) return '';
  const id = new URLSearchParams(search).get('evento');
  return eventUuid.test(id) ? 'evento-' + id.toLowerCase() : '';
}

export function detailSlug(pathname, search = currentSearch()) {
  const event = eventSlug(pathname, search);
  if (event) return event;
  return pathname.replace(/(?:\/index\.html)?\/+$/, '').replace(/\/index\.html$/, '').split('/').filter(Boolean).at(-1) || '';
}

export function routeForPath(pathname = window.location.pathname, search = currentSearch()) {
  const prefix = base || '';
  const relative = prefix && pathname.startsWith(`${prefix}/`) ? pathname.slice(prefix.length) : pathname;
  const clean = relative.replace(/index\.html$/, '').replace(/\/+$/, '') || '/';
  if (clean === '/') return 'home';
  if (clean === '/eventos' && eventSlug(pathname, search)) return 'evento-detalle';
  if (clean.startsWith('/eventos/') && clean !== '/eventos') return 'evento-detalle';
  if (clean.startsWith('/artistas/') && clean !== '/artistas') return 'artista-detalle';
  if (clean.startsWith('/foros/') && clean !== '/foros') return 'foro-detalle';
  return ({'/comunidad':'comunidad','/explorar':'explorar','/eventos':'eventos','/artistas':'artistas','/foros':'foros','/mapa':'mapa','/favoritos':'favoritos','/onboarding/intereses':'onboarding','/para-creadores':'creadores','/unete':'unete','/convocatorias':'convocatorias','/sobre-cuicoyan':'sobre','/ayuda':'ayuda','/accesibilidad':'accesibilidad','/privacidad':'privacidad','/terminos':'terminos','/invitacion':'invitacion','/admin':'admin','/perfil':'perfil','/cuenta':'cuenta'})[clean] || 'not-found';
}
