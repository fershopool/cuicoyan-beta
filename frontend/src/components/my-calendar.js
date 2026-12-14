import { routes, withBase } from '../config/routes.js';
import { el } from '../utils/dom.js';
import { isPublicListing } from '../config/public-release.js';
import { EVENT_TIME_ZONE, cityDay } from '../utils/cdmx-calendar.js';
import { CALENDAR_CHANGED, CALENDAR_KEY, CALENDAR_LABELS, calendarCanSet, calendarSnapshot, getCalendar, resolveCalendarRows, setCalendar } from '../services/my-calendar.service.js';

const calendarPath = () => routes.miCalendario || withBase('/mi-calendario/');
const when = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short', timeZone: EVENT_TIME_ZONE });
const feedback = { unavailable: 'No se pudo guardar: este navegador no permite el almacenamiento local.', full: 'Tu calendario tiene 300 eventos. Quita alguno para guardar otro.', 'not-available': 'No puedes elegir ese estado para este evento.' };
const btn = (text, onclick, attrs = {}) => el('button', { type: 'button', className: 'button secondary', text, onclick, attrs });
const activeFor = (event) => getCalendar().find((row) => row.slug === event.slug)?.status || null;

export function myCalendarActions(event, { history = false, onChanged = null } = {}) {
  if (!calendarSnapshot(event) || (!history && !isPublicListing(event))) return null;
  const row = el('div', { className: 'my-calendar-controls', attrs: { role: 'group', 'aria-label': 'Mi calendario' } });
  const status = el('span', { className: 'muted', attrs: { role: 'status' } });
  let active = activeFor(event);
  function change(next) {
    const result = setCalendar(event, next);
    if (!result.ok) { status.textContent = feedback[result.reason]; return; }
    active = next;
    status.textContent = next ? CALENDAR_LABELS[next] + ' · guardado en este navegador.' : 'Evento quitado de tu calendario.';
    refresh();
    window.dispatchEvent(new CustomEvent(CALENDAR_CHANGED, { detail: { slug: event.slug } }));
    if (onChanged) onChanged(active);
  }
  function refresh() {
    const choices = Object.entries(CALENDAR_LABELS).filter(([key]) => calendarCanSet(event, key));
    row.replaceChildren(...[...choices.map(([key, label]) => btn(label, () => change(key), { 'aria-pressed': String(active === key) })),
      active ? btn('Quitar del calendario', () => change(null)) : null,
      !history ? el('a', { href: calendarPath(), text: 'Mi calendario' }) : null, status].filter(Boolean));
  }
  if (!active && !Object.keys(CALENDAR_LABELS).some((key) => calendarCanSet(event, key))) return null;
  refresh();
  return row;
}

// Pass the shared eventSchedule as an optional third parameter.
export function renderMyCalendar(mount, getEvent, schedule) {
  const entries = el('div');
  const status = el('p', { className: 'muted', attrs: { role: 'status' } });
  let filter = 'planned';
  const tab = (value, label) => btn(label, () => {
    filter = value;
    paint();
  }, { 'aria-pressed': String(filter === value) });
  const planned = tab('planned', 'Quiero ir');
  const attended = tab('attended', 'Ya fui');
  const filters = el('div', { className: 'my-calendar-tabs', attrs: { role: 'group', 'aria-label': 'Lista de planes' } }, [planned, attended]);
  const main = el('main', { id: 'contenido', className: 'app-page my-calendar' }, [el('div', { className: 'app-wrap' }, [
    el('header', { className: 'page-heading' }, [el('h1', { text: 'Mi calendario' }), el('p', { text: 'Guarda a qué eventos quieres ir y marca los que ya visitaste. No es una reserva ni confirma asistencia.' }), el('p', { className: 'muted', text: 'Tus planes se quedan en este navegador. Si borras sus datos, se perderán. No necesitas una cuenta.' }), el('div', { className: 'my-calendar-links' }, [el('a', { href: routes.eventos, text: 'Buscar en la agenda' }), el('a', { href: routes.eventos + '?date=past', text: 'Ver eventos pasados' })])]), filters, status, entries,
  ])]);
  function paint() {
    planned.setAttribute('aria-pressed', String(filter === 'planned'));
    attended.setAttribute('aria-pressed', String(filter === 'attended'));
    const items = resolveCalendarRows(getCalendar(), getEvent).filter((item) => item.status === filter)
      .sort((a, b) => (filter === 'planned' ? 1 : -1) * a.startsAt.localeCompare(b.startsAt));
    const title = CALENDAR_LABELS[filter];
    const emptyText = filter === 'planned' ? 'En la ficha de un evento próximo, toca «Quiero ir» para guardarlo aquí.' : 'Marca «Ya fui» en la ficha de un evento pasado o desde tus planes. No se marca automáticamente.';
    function renderItem(item) {
      const heading = item.available ? el('a', { href: routes.evento(item.slug), text: item.title }) : item.title;
      const note = item.cancelled ? 'Evento cancelado' : !item.available ? 'Ya no aparece en la agenda · datos guardados' : item.past && item.status === 'planned' ? 'La fecha ya pasó · decide si fuiste' : '';
      return el('article', { className: 'my-calendar-item' }, [
        el('h3', {}, [heading]), el('p', {}, [when.format(new Date(item.startsAt)) + ' · hora CDMX', item.venueName ? ' · ' + item.venueName : null]),
        note ? el('p', { className: 'muted', text: note }) : null,
        myCalendarActions(item, { history: true, onChanged: (next) => {
          paint();
          (filter === 'planned' ? planned : attended).focus();
          status.textContent = next ? 'Movido a «' + CALENDAR_LABELS[next] + '».' : 'Evento quitado de tu calendario.';
        } }),
      ]);
    }
    if (schedule) entries.replaceChildren(schedule({ items, renderItem, title, emptyText, defaultView: 'calendar', urlState: false, listClass: 'my-calendar-list', initialMonth: items.length && !items.some((item) => cityDay(item.startsAt).slice(0, 7) === cityDay().slice(0, 7)) ? cityDay(items[0].startsAt).slice(0, 7) : undefined }));
    else entries.replaceChildren(el('section', { className: 'my-calendar-list' }, [el('h2', { text: title }), ...(items.length ? items.map(renderItem) : [el('p', { text: emptyText })])]));
  }
  function onStorage(event) {
    if (!main.isConnected) { window.removeEventListener('storage', onStorage); return; }
    if (!event.key || event.key === CALENDAR_KEY) paint();
  }
  window.addEventListener('storage', onStorage);
  mount(main);
  paint();
  return main;
}
