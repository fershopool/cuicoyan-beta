import { el } from '../utils/dom.js';
import { eventsByCityDay, calendarMonthDays, formatCalendarMonth, formatCalendarDay, isCalendarMonth, shiftCalendarMonth, todayInMexico } from '../utils/event-schedule.js';

const weekdays = [['Lun','Lunes'],['Mar','Martes'],['Mié','Miércoles'],['Jue','Jueves'],['Vie','Viernes'],['Sáb','Sábado'],['Dom','Domingo']];
const plural = (n) => `${n} evento${n === 1 ? '' : 's'}`;

export function eventSchedule({ items, renderItem, listClass = 'event-rows', title = 'Vista de fechas', emptyText = 'Aún no hay fechas confirmadas.', defaultView = 'list', urlState = true, initialMonth }) {
  const today = todayInMexico();
  const nowMonth = today.slice(0, 7);
  const query = urlState ? new URLSearchParams(location.search) : new URLSearchParams();
  let mode = query.get('vista') === 'calendario' ? 'calendar' : query.get('vista') === 'lista' ? 'list' : defaultView;
  let month = isCalendarMonth(query.get('mes')) ? query.get('mes') : isCalendarMonth(initialMonth) ? initialMonth : nowMonth;
  let picked = query.get('dia') || '';
  const body = el('div', { className: 'schedule-body' });
  const count = el('span', { className: 'sr-only', attrs: { role: 'status', 'aria-live': 'polite' } });
  const listButton = el('button', { className: 'button secondary', type: 'button', text: 'Lista' });
  const calendarButton = el('button', { className: 'button secondary', type: 'button', text: 'Calendario' });
  const switcher = el('div', { className: 'schedule-switch', attrs: { role: 'group', 'aria-label': title } }, [listButton, calendarButton]);
  const root = el('section', { className: 'event-schedule', attrs: { 'aria-label': title } }, [switcher, count, body]);

  function remember() {
    if (!urlState) return;
    const url = new URL(location.href);
    if (mode === 'calendar') {
      url.searchParams.set('vista', 'calendario');
      url.searchParams.set('mes', month);
      if (picked) url.searchParams.set('dia', picked); else url.searchParams.delete('dia');
    } else {
      ['vista','mes','dia'].forEach((key) => url.searchParams.delete(key));
      if (defaultView === 'calendar') url.searchParams.set('vista','lista');
    }
    history.replaceState(history.state, '', url);
  }

  function eventList(entries, absence) {
    return entries.length
      ? el('div', { className: listClass }, entries.map(renderItem))
      : el('p', { className: 'empty-state', text: absence });
  }

  function repaint(focusKey = '') {
    listButton.setAttribute('aria-pressed', String(mode === 'list'));
    calendarButton.setAttribute('aria-pressed', String(mode === 'calendar'));
    if (mode === 'list') { count.textContent = plural(items.length); body.replaceChildren(eventList(items, emptyText)); return; }

    const grouped = eventsByCityDay(items, month);
    if (!grouped.has(picked)) picked = '';
    const shown = picked ? grouped.get(picked) : [...grouped.values()].flat();
    const up = shiftCalendarMonth(month, 1);
    const down = shiftCalendarMonth(month, -1);
    const period = formatCalendarMonth(month);
    const titleFor = (day) => formatCalendarDay(day);
    const switchMonth = (next, focus) => { if (next) { month = next; picked = ''; remember(); repaint(focus); } };
    const previous = el('button', { className: 'button secondary schedule-arrow', type: 'button', text: '‹', dataset: { calFocus: 'previous' }, disabled: !down, attrs: { 'aria-label': 'Mes anterior' }, onclick: () => switchMonth(down, 'previous') });
    const next = el('button', { className: 'button secondary schedule-arrow', type: 'button', text: '›', dataset: { calFocus: 'next' }, disabled: !up, attrs: { 'aria-label': 'Mes siguiente' }, onclick: () => switchMonth(up, 'next') });
    const reset = el('button', { className: 'button secondary', type: 'button', text: 'Este mes', dataset: { calFocus: 'today' }, onclick: () => switchMonth(nowMonth, 'today') });
    const header = el('div', { className: 'schedule-controls' }, [previous, el('h3', { text: period }), next, reset]);
    const cells = calendarMonthDays(month).map((day) => {
      if (!day) return el('span', { className: 'schedule-cell is-padding', attrs: { 'aria-hidden': 'true' } });
      const n = grouped.get(day)?.length || 0;
      const cellChildren = [el('span', { text: String(Number(day.slice(-2))) }), n ? el('span', { className: 'schedule-total', text: String(n), attrs: { 'aria-hidden': 'true' } }) : null];
      if (!n) return el('span', { className: 'schedule-cell', attrs: day === today ? { 'aria-current': 'date' } : {}, title: titleFor(day) }, cellChildren);
      return el('button', { className: 'schedule-cell has-events', type: 'button', dataset: { calFocus: day }, attrs: { 'aria-label': titleFor(day) + ': ' + plural(n), 'aria-pressed': String(picked === day), ...(day === today ? { 'aria-current': 'date' } : {}) }, onclick: () => { picked = picked === day ? '' : day; remember(); repaint(day); } }, cellChildren);
    });
    const grid = el('div', { className: 'schedule-grid', attrs: { 'aria-label': period } }, [
      ...weekdays.map(([short,long]) => el('abbr', { className: 'schedule-weekday', title: long, text: short })),
      ...cells,
    ]);
    const all = picked ? el('button', { className: 'button secondary', type: 'button', text: 'Ver todo el mes', onclick: () => { const previousDay = picked; picked = ''; remember(); repaint(previousDay); } }) : null;
    count.textContent = (picked ? titleFor(picked) : period) + ': ' + plural(shown.length);
    body.replaceChildren(header, grid, el('div', { className: 'schedule-summary' }, [el('h3', { text: picked ? titleFor(picked) : 'Eventos del mes' }), all]), eventList(shown, items.length ? 'No hay eventos para mostrar este mes con esta selección.' : emptyText));
    if (focusKey) [...body.querySelectorAll('[data-cal-focus]')].find((node) => node.dataset.calFocus === focusKey)?.focus({ preventScroll: true });
  }

  function switchMode(next) {
    if (next !== mode) { mode = next; remember(); repaint(); }
  }
  listButton.addEventListener('click', () => switchMode('list'));
  calendarButton.addEventListener('click', () => switchMode('calendar'));
  repaint();
  return root;
}
