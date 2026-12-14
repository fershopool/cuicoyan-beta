import { agendaOnly, isPilotRoute } from '../config/edition.js';
import { el, $, announce } from '../utils/dom.js';
import { routes, routeForPath, withBase } from '../config/routes.js';
import { environment } from '../config/environment.js';
import { getPreferences, savePreferences } from '../services/preferences.service.js';
import { getSession, signInWithGoogle, signOut, isConfigured } from '../services/supabase.service.js';
import { displayNameFrom, avatarFrom } from '../services/supabase-logic.js';
import { syncFavorites, endFavoritesSession, clearFavorites } from '../services/favorites.service.js';
import { icon } from './icons.js';
import { myPlans } from '../services/events.service.js';
import { noticeCount, noticesLabel, EVENT_NOTICES_CHANGED, PLAN_NOTICES_ID } from '../services/event-notices.js';

const nav = [
  ['Inicio', routes.home, 'home'], ['Comunidad', routes.comunidad, 'comunidad'], ['Explorar', routes.explorar, 'explorar'], ['Eventos', routes.eventos, 'eventos'],
  ['Artistas', routes.artistas, 'artistas'], ['Foros', routes.foros, 'foros'], ['Mapa', routes.mapa, 'mapa'],
  ['Para creadores', routes.creadores, 'creadores'], ['Perfil', routes.perfil, 'perfil'],
  ['Sobre Cuicoyan', routes.sobre, 'sobre'],
];

// «Perfil» solo se ve con sesión: CSS oculta [data-session-only] mientras html[data-session] no es "si" (profiles-remote.service.js).
const SESSION_ONLY = new Set(['perfil']);
function link(label, href, key, current) { return el('a', { href, text: label, attrs: { ...(current === key ? { 'aria-current': 'page' } : {}), ...(SESSION_ONLY.has(key) ? { 'data-session-only': '' } : {}) } }); }

function dockLink(label, href, key, iconName, current) {
  return el('a', { className: 'dock-link', href, dataset: { tone: key }, attrs: current === key ? { 'aria-current': 'page' } : {} }, [
    icon(iconName, { size: 28, className: 'dock-icon', strokeWidth: 1.6 }),
    el('small', { text: label }),
  ]);
}

export function renderShell(routeKey) {
  ensureSiteIcon();
  const current = routeKey || routeForPath();
  document.body.dataset.route = current;
  const dockItems = [
    ['Inicio', routes.home, 'home', 'calendar'],
    ['Artistas', routes.artistas, 'artistas', 'users'],
    ['Mapa', routes.mapa, 'mapa', 'map'],
    ['Favoritos', routes.favoritos, 'favoritos', 'heart'],
    ['Mi calendario', routes.miCalendario, 'mi-calendario', 'calendar'],
  ];
  // Acceso a la cuenta en móvil: el botón del encabezado está oculto en pantallas chicas. Sin Supabase configurado no aparece.
  if (isConfigured()) dockItems.push(['Mi cuenta', routes.cuenta, 'cuenta', 'user']);
  const header = el('header', { className: 'site-header' }, [
    el('div', { className: 'container header-inner' }, [
      el('button', { className: 'icon-button menu-button', id: 'menu-toggle', type: 'button', attrs: { 'aria-label': 'Abrir menú', 'aria-expanded': 'false', 'aria-controls': 'mobile-drawer' } }, [icon('menu', { size: 22 })]),
      el('a', { className: 'brand', href: routes.home, attrs: { 'aria-label': 'Cuicoyan, inicio' } }, [el('img', { src: relativeAsset('public/cuicoyan-logo.png'), alt: '' }), el('span', { className: 'brand-copy' }, [el('strong', { className: 'brand-name', text: 'Cuicoyan' }), el('small', { className: 'brand-tagline', text: 'Donde la ciudad\nencuentra su escenario.' })])]),
      el('nav', { className: 'main-nav', attrs: { 'aria-label': 'Navegación principal' } }, nav.filter(([, , key]) => !agendaOnly || !isPilotRoute(key)).map(([label, href, key]) => link(label, href, key, current))),
      el('div', { className: 'header-tools' }, [
        el('button', { className: 'icon-button theme-toggle', id: 'theme-toggle', type: 'button', attrs: { 'aria-label': 'Cambiar tema', 'aria-pressed': 'false' } }, [icon('sun', { size: 17 }), icon('moon', { size: 17 })]),
        agendaOnly ? null : el('a', { className: 'button', href: routes.unete, text: 'Únete a Cuicoyan' }),
      ]),
    ]),
    el('div', { className: 'mobile-drawer', id: 'mobile-drawer', attrs: { hidden: '' } }, [el('nav', { attrs: { 'aria-label': 'Navegación móvil' } }, nav.filter(([, , key]) => !agendaOnly || !isPilotRoute(key)).map(([label, href, key]) => link(label, href, key, current))), agendaOnly ? null : el('a', { className: 'button', href: routes.unete, text: 'Únete a Cuicoyan' })]),
  ]);
  const dock = el('nav', { className: 'app-dock', attrs: { 'aria-label': 'Navegación rápida', style: `--dock-count:${dockItems.length}` } }, dockItems.map(([label, href, key, iconName]) => dockLink(label, href, key, iconName, current)));
  document.body.prepend(el('a', { className: 'skip-link', href: '#contenido', text: 'Saltar al contenido' }));
  document.body.prepend(header);
  document.body.append(dock);
  document.body.append(el('div', { className: 'bg-flora', attrs: { 'aria-hidden': 'true' } }));
  document.body.append(el('div', { id: 'site-live', className: 'sr-only', attrs: { 'aria-live': 'polite', 'aria-atomic': 'true' } }));
  void mountSessionButton(header, dock);
  setupShell();
}

// Encabezado con la sesión de Google (Supabase). Sin configuración no aparece nada y la página sigue funcionando.
let paintLiveNotices;
if (typeof window !== 'undefined') window.addEventListener(EVENT_NOTICES_CHANGED, (event) => paintLiveNotices?.(event.detail));

async function mountSessionButton(header, dock) {
  if (!isConfigured()) return;
  let session;
  try { session = await getSession(); } catch { return; } // p. ej. CSP de /unete, /invitacion y /admin: sin botón, sin romper
  if (!header.isConnected) return;
  paintAccount(header, session);
  if (!session) return;
  const userId = session.user.id;
  const mobileAccount = dock.querySelector('[data-tone="cuenta"]');
  const links = [...header.querySelectorAll('[data-account="me"]'), mobileAccount].filter(Boolean);
  const original = links.map((link) => ({ link, href: link.href, label: link.getAttribute('aria-label') || 'Mi cuenta' }));
  let received = false;
  function paintCount(count) {
    const status = noticesLabel(count);
    for (const { link, href, label } of original) {
      link.href = status ? routes.cuenta + '#' + PLAN_NOTICES_ID : href;
      link.setAttribute('aria-label', status ? `${label}, ${status}` : label);
      link.querySelector('.account-notice-count')?.remove();
      if (status) link.append(el('span', { className: 'account-notice-count', text: String(count), attrs: { 'aria-hidden': 'true' } }));
    }
  }
  paintLiveNotices = (detail) => {
    if (!header.isConnected || !detail || detail.userId !== userId || !Number.isInteger(detail.count)) return;
    received = true; paintCount(detail.count);
  };
  void myPlans(userId).then((plans) => {
    if (header.isConnected && !received) paintCount(noticeCount(plans));
  }).catch(() => { /* red o migración: no se muestra un contador engañoso */ });
  try {
    const changed = await syncFavorites(session.user.id);
    if (changed) window.dispatchEvent(new Event('cuicoyan:favorites-sync'));
  } catch { /* sin red: favoritos locales */ }
}

function paintAccount(header, session) {
  header.querySelectorAll('[data-account]').forEach((node) => node.remove());
  header.querySelector('.header-tools')?.prepend(...accountNodes(session));
  header.querySelector('.mobile-drawer')?.append(...accountNodes(session));
}

function accountNodes(session) {
  if (!session) {
    return [el('button', { className: 'button ghost', type: 'button', text: 'Iniciar sesión con Google', dataset: { account: 'in' }, onclick: signIn })];
  }
  const name = displayNameFrom(session);
  const avatar = avatarFrom(session);
  return [
    el('a', { className: 'account-chip', href: routes.cuenta, dataset: { account: 'me' }, attrs: { 'aria-label': `Mi cuenta: ${name}` } }, [
      avatar ? el('img', { className: 'account-avatar', src: avatar, alt: '', attrs: { referrerpolicy: 'no-referrer' } }) : null,
      el('span', { text: name }),
    ]),
    el('button', { className: 'button ghost', type: 'button', text: 'Cerrar sesión', dataset: { account: 'out' }, onclick: async () => { await signOut(); endFavoritesSession(); clearFavorites(); window.location.href = routes.home; } }),
  ];
}

function signIn() {
  signInWithGoogle(`${window.location.origin}${routes.cuenta}`).catch(() => announce('No pudimos iniciar tu sesión. Inténtalo de nuevo.'));
}

function ensureSiteIcon() {
  document.querySelectorAll('link[rel="icon"], link[rel="apple-touch-icon"]').forEach((link) => link.remove());
  const add = (rel, href, extra = {}) => document.head.append(Object.assign(document.createElement('link'), { rel, href: withBase(href), ...extra }));
  add('icon', '/public/tab.ico?v=5', { sizes: '16x16 32x32 48x48' });
  add('icon', '/public/tab-32.png?v=5', { type: 'image/png', sizes: '32x32' });
  add('icon', '/public/tab-64.png?v=5', { type: 'image/png', sizes: '64x64' });
  add('apple-touch-icon', '/public/apple-touch-icon.png?v=5');
}

function relativeAsset(path) {
  return withBase(`/${path}`);
}

function setupShell() {
  const prefs = getPreferences();
  const root = document.documentElement;
  root.dataset.theme = prefs.theme || 'system';
  const toggle = $('#theme-toggle');
  toggle?.addEventListener('click', () => {
    const next = root.dataset.theme === 'dark' ? 'light' : root.dataset.theme === 'light' ? 'system' : 'dark';
    root.dataset.theme = next; savePreferences({ theme: next }); toggle.setAttribute('aria-label', `Tema ${next}`); announce(`Tema ${next === 'system' ? 'del sistema' : next} activado`);
  });
  const menu = $('#menu-toggle'); const drawer = $('#mobile-drawer');
  menu?.addEventListener('click', () => { const open = !drawer.hidden; drawer.hidden = open; drawer.classList.toggle('open', !open); menu.setAttribute('aria-expanded', String(!open)); menu.setAttribute('aria-label', open ? 'Abrir menú' : 'Cerrar menú'); if (!open) drawer.querySelector('a')?.focus(); });
  drawer?.addEventListener('click', (event) => { if (event.target.matches('a')) { drawer.hidden = true; drawer.classList.remove('open'); menu?.setAttribute('aria-expanded', 'false'); } });
}

export function renderFooter() {
  const ollin = environment.ollinUrl;
  document.body.append(el('footer', { className: 'site-footer' }, [
    el('div', { className: 'container' }, [
      el('div', { className: 'footer-grid' }, [
        el('div', { className: 'prose' }, [el('a', { className: 'brand', href: routes.home }, [el('img', { src: relativeAsset('public/cuicoyan-logo.png'), alt: '' }), el('span', { className: 'brand-copy' }, [el('strong', { className: 'brand-name', text: 'Cuicoyan' }), el('small', { className: 'brand-tagline', text: 'Donde la ciudad encuentra su escenario.' })])]), el('p', { className: 'muted', text: 'Una guía para encontrar cultura viva cerca de ti.' }), el('p', { className: 'demo-label', text: agendaOnly ? 'Agenda pública' : 'Versión beta' })]),
        el('nav', { attrs: { 'aria-label': 'Descubrimiento' } }, [el('strong', { text: 'Descubre' }), el('a', { href: routes.explorar, text: 'Explorar' }), el('a', { href: routes.eventos, text: 'Eventos' }), el('a', { href: routes.artistas, text: 'Artistas' }), el('a', { href: routes.foros, text: 'Foros' }), el('a', { href: routes.mapa, text: 'Mapa cultural' })]),
        el('nav', { attrs: { 'aria-label': 'Participación' } }, [el('strong', { text: 'Participa' }), agendaOnly ? null : el('a', { href: routes.creadores, text: 'Para creadores' }), agendaOnly ? null : el('a', { href: routes.unete, text: 'Únete' }), agendaOnly ? null : el('a', { href: routes.convocatorias, text: 'Convocatorias' }), el('a', { href: routes.favoritos, text: 'Favoritos' }), el('a', { href: routes.miCalendario, text: 'Mi calendario' })]),
        el('nav', { attrs: { 'aria-label': 'Información' } }, [el('strong', { text: 'Cuicoyan' }), el('a', { href: routes.sobre, text: 'Sobre Cuicoyan' }), el('a', { href: routes.ayuda, text: 'Ayuda' }), el('a', { href: routes.accesibilidad, text: 'Accesibilidad' }), el('a', { href: routes.privacidad, text: 'Privacidad' }), el('a', { href: routes.terminos, text: 'Términos' })]),
      ]),
      el('div', { className: 'footer-bottom' }, [el('span', { text: agendaOnly ? 'Consulta siempre los horarios y el acceso en la fuente original.' : 'Contenido demostrativo: verifica datos, derechos y canales antes de publicar.' }), ollin ? el('a', { href: ollin, text: 'Conoce a Ollin', attrs: { target: '_blank', rel: 'noopener noreferrer' } }) : null]),
    ]),
  ]));
}
