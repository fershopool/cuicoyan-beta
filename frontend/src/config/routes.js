import { environment } from './environment.js';

const base = (environment.baseUrl || '/').replace(/\/+$/, '');
export function withBase(path) {
  if (!path || path === '#') return path;
  if (path.startsWith('#')) return base ? `${base}/${path}` : `/${path}`;
  if (path.startsWith('http')) return path;
  const relative = path.startsWith('/') ? path : `/${path}`;
  const release = environment.assetRevision && /^\/(?:src\/assets(?:\/|$)|public\/)/.test(relative)
    ? `/r/${environment.assetRevision}` : '';
  return `${base}${release}${relative}` || '/';
}

export const routes = {
  comunidad: withBase('/comunidad/'), publicacion: (id) => `${withBase('/comunidad/')}?publicacion=${encodeURIComponent(id)}`,
  carteleraCdmx: withBase('/cartelera-cdmx/'), home: withBase('/'), explorar: withBase('/explorar/'), eventos: withBase('/eventos/'), artistas: withBase('/artistas/'), foros: withBase('/foros/'), mapa: withBase('/mapa/'),
  miCalendario: withBase('/mi-calendario/'), favoritos: withBase('/favoritos/'), onboarding: withBase('/onboarding/intereses/'), creadores: withBase('/para-creadores/'), unete: withBase('/unete/'),
  convocatorias: withBase('/convocatorias/'), sobre: withBase('/sobre-cuicoyan/'), ayuda: withBase('/ayuda/'), accesibilidad: withBase('/accesibilidad/'),
  privacidad: withBase('/privacidad/'), terminos: withBase('/terminos/'), invitacion: withBase('/invitacion/'), admin: withBase('/admin/'), perfil: withBase('/perfil/'), cuenta: withBase('/cuenta/'), evento: (slug) => /^evento-/i.test(slug) && eventUuid.test(slug.slice(7)) ? withBase('/eventos/') + '?evento=' + slug.slice(7) : officialEventSlug.test(slug) ? withBase('/eventos/') + '?evento=' + slug : withBase(`/eventos/${slug}/`), artista: (slug) => withBase(`/artistas/${slug}/`), foro: (slug) => officialVenueSlug.test(slug) ? withBase('/foros/') + '?foro=' + slug : withBase(`/foros/${slug}/`),
};

// Las páginas estáticas de /eventos/ y /foros/ sirven las fichas con HTTP 200.
const eventUuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const officialEventSlug = /^oficial-[a-z0-9-]{1,95}$/;
const officialVenueSlug = /^guia-[a-z0-9-]{1,64}$/;
const currentSearch = () => typeof window === 'undefined' ? '' : window.location.search;
function eventSlug(pathname, search) {
  if (!/\/eventos(?:\/index\.html|\/)?$/.test(pathname)) return '';
  const id = new URLSearchParams(search).get('evento');
  return eventUuid.test(id) ? 'evento-' + id.toLowerCase() : officialEventSlug.test(id) ? id : '';
}
function venueSlug(pathname, search) {
  if (!/\/foros(?:\/index\.html|\/)?$/.test(pathname)) return '';
  const id = new URLSearchParams(search).get('foro');
  return officialVenueSlug.test(id) ? id : '';
}

export function detailSlug(pathname, search = currentSearch()) {
  const shared = eventSlug(pathname, search) || venueSlug(pathname, search);
  if (shared) return shared;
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
  if (clean === '/foros' && venueSlug(pathname, search)) return 'foro-detalle';
  if (clean.startsWith('/foros/') && clean !== '/foros') return 'foro-detalle';
  return ({'/cartelera-cdmx':'cartelera-cdmx','/comunidad':'comunidad','/explorar':'explorar','/eventos':'eventos','/artistas':'artistas','/foros':'foros','/mapa':'mapa','/favoritos':'favoritos','/mi-calendario':'mi-calendario','/onboarding/intereses':'onboarding','/para-creadores':'creadores','/unete':'unete','/convocatorias':'convocatorias','/sobre-cuicoyan':'sobre','/ayuda':'ayuda','/accesibilidad':'accesibilidad','/privacidad':'privacidad','/terminos':'terminos','/invitacion':'invitacion','/admin':'admin','/perfil':'perfil','/cuenta':'cuenta'})[clean] || 'not-found';
}
