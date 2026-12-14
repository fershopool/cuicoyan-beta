// /perfil/ con perfiles creados: tus artistas y foros, y la publicación de eventos de los ya aprobados.
import { el, announce } from '../utils/dom.js';
import { routes } from '../config/routes.js';
import { cityDay, cityDateTimeToInstant, daysUntilSaturday, shiftCityDay, EVENT_TIME_ZONE } from '../utils/cdmx-calendar.js';
import { avatar } from './cards.js';
import { readImage } from './profile-kit.js';
import { creditControls, incomingInvitations } from './event-participation.js';
import { openDialog } from './stories.js';
import { getCategories } from '../services/content.service.js';
import { publicUrl } from '../services/profiles-remote.service.js';
import { STATUS_LABELS, MAX_PER_KIND } from '../services/profiles-logic.js';
import { suggestCategories } from '../services/search-logic.js';
import { listProfileEvents, createEvent, updateEvent, deleteLegacyEvent } from '../services/events.service.js';

const KIND_TITLE = { artista: 'Artista', foro: 'Foro cultural' };
const when = (value) => new Date(value).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short', timeZone: EVENT_TIME_ZONE });

export function eventsDialog(profile) {
  const { kind } = profile;
  const input = (id, props) => el('input', { id, ...props });
  const title = input('ev-title', { type: 'text', maxLength: 160 });
  const date = input('ev-date', { type: 'date', min: cityDay() });
  const time = el('select', { id: 'ev-time' }, Array.from({ length: 36 }, (_, i) => { const m = 360 + i * 30; const v = `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${m % 60 ? '30' : '00'}`; return el('option', { value: v, text: v, selected: v === '19:00' }); }));
  const quick = el('div', { className: 'ev-quick' }, [['Hoy', () => 0], ['Mañana', () => 1], ['Este sábado', daysUntilSaturday]].map(([label, days]) => el('button', { type: 'button', className: 'pe-chip', text: label, onclick: () => { const today = cityDay(); date.value = shiftCityDay(today, days(today)); } })));
  const place = input('ev-place', { type: 'text', maxLength: 160, placeholder: 'Nombre del lugar y colonia' });
  const price = input('ev-price', { type: 'text', maxLength: 60, placeholder: 'Entrada libre, $150…' });
  const category = el('select', { id: 'ev-category' }, getCategories().filter((c) => c.slug !== 'todos').map((c) => el('option', { value: c.slug, text: c.label })).concat(el('option', { value: '__otra', text: 'Otra (escríbela)…' })));
  const custom = input('ev-category-custom', { type: 'text', maxLength: 40, placeholder: 'Ej. Lucha libre, Cine de barrio', hidden: true });
  const suggestions = el('div', { className: 'ev-quick', attrs: { 'aria-live': 'polite' } });
  const labelOf = (slug) => getCategories().find((c) => c.slug === slug)?.label || '';
  const pick = (label) => {
    const known = getCategories().find((c) => c.slug !== 'todos' && c.label.toLowerCase() === label.toLowerCase());
    category.value = known ? known.slug : '__otra';
    custom.hidden = Boolean(known);
    if (!known) custom.value = label;
    refresh();
  };
  // Parecidas a la categoría elegida o escrita (fandango → huapango, sones huastecos…).
  function refresh() {
    const base = category.value === '__otra' ? custom.value : labelOf(category.value);
    const current = (category.value === '__otra' ? custom.value : labelOf(category.value)).toLowerCase();
    const list = suggestCategories(base).filter((label) => label.toLowerCase() !== current);
    suggestions.replaceChildren(...(list.length ? [el('small', { className: 'muted', text: 'Parecidas:' }), ...list.map((label) => el('button', { type: 'button', className: 'pe-chip', text: label, onclick: () => pick(label) }))] : []));
  }
  category.addEventListener('change', () => { custom.hidden = category.value !== '__otra'; if (!custom.hidden) custom.focus(); refresh(); });
  custom.addEventListener('input', refresh);
  window.setTimeout(refresh, 0);
  const description = el('textarea', { id: 'ev-description', maxLength: 2000, rows: 3 });
  const file = input('ev-image', { type: 'file', accept: 'image/*' });
  const message = el('p', { className: 'form-error', attrs: { role: 'alert' } });
  const submit = el('button', { type: 'submit', className: 'button', text: 'Publicar evento' });
  const field = (label, control) => el('div', { className: 'pe-field' }, [el('label', { htmlFor: control.id, text: label }), control]);
  const list = el('ul', { className: 'event-own-list', attrs: { 'aria-live': 'polite' } });

  let editing = null;
  const formTitle = el('h3', { text: 'Nuevo evento' });
  const back = el('button', { type: 'button', className: 'button ghost', text: 'Dejar de editar', hidden: true, onclick: resetEditor });
  function resetEditor() {
    editing = null;
    form.reset(); custom.hidden = true;
    file.disabled = false; file.parentElement.hidden = false; back.hidden = true;
    formTitle.textContent = 'Nuevo evento'; submit.textContent = 'Publicar evento'; message.textContent = ''; refresh();
  }
  function edit(row) {
    resetEditor(); editing = row;
    formTitle.textContent = 'Editar evento'; submit.textContent = 'Guardar cambios'; back.hidden = false;
    file.disabled = true; file.parentElement.hidden = true;
    title.value = row.title; date.value = cityDay(row.starts_at);
    const localTime = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: EVENT_TIME_ZONE }).format(new Date(row.starts_at));
    if (![...time.options].some((o) => o.value === localTime)) time.append(el('option', { value: localTime, text: localTime }));
    time.value = localTime; place.value = row.place; price.value = row.price; description.value = row.description;
    category.value = labelOf(row.category) ? row.category : '__otra'; custom.hidden = category.value !== '__otra';
    if (!custom.hidden) custom.value = row.category;
    refresh(); title.focus();
  }
  const paint = async () => {
    try {
      const rows = await listProfileEvents(kind, profile.id);
      list.replaceChildren(...(rows.length ? rows.map((row) => {
        const active = !!row.changed_at && !row.cancelled && Date.parse(row.starts_at) > Date.now();
        const info = el('span', {}, [el('a', { href: routes.evento('evento-' + row.id), text: row.title }), el('small', { className: 'muted', text: ' · ' + when(row.starts_at) + (row.cancelled ? ' · Cancelado' : '') })]);
        const actions = active ? el('div', { className: 'hub-actions' }, [
          el('button', { type: 'button', className: 'button secondary', text: 'Editar', onclick: () => edit(row) }),
          el('button', { type: 'button', className: 'button ghost', text: 'Cancelar evento', onclick: async () => {
            if (!window.confirm('¿Cancelar «' + row.title + '»? El enlace seguirá mostrando la cancelación.')) return;
            try {
              await updateEvent(row, { cancelled: true });
              if (editing?.id === row.id) resetEditor();
              announce('Evento cancelado'); await paint();
            } catch { message.textContent = 'No pudimos cancelar el evento; vuelve a abrir la lista.'; }
          } }),
        ]) : !row.changed_at ? el('div',{className:'hub-actions'},[
          el('button',{type:'button',className:'button ghost',text:'Quitar evento',onclick:async()=> {
            if (!window.confirm('¿Quitar este evento de la agenda?')) return;
            try { await deleteLegacyEvent(row.id); await paint(); } catch {message.textContent='No pudimos quitar el evento.';}
          }})
        ]) : null;
        return el('li', {}, [el('div', { className: 'pe-field' }, [info, actions, active ? creditControls(row, paint) : null])]);
      }) : [el('li', { className: 'muted', text: 'Aún no has publicado eventos.' })]));
    } catch { list.replaceChildren(el('li', { className: 'form-error', text: 'No pudimos cargar tus eventos.' })); }
  };

  const form = el('form', { className: 'pe-form ev-form', attrs: { novalidate: '' } }, [
    field('Título', title), field('Día', date), quick, field('Hora de Ciudad de México', time), kind === 'artista' ? field('Lugar', place) : null,
    field('Precio', price), field('Categoría', category), custom, suggestions, field('Descripción', description), field('Imagen (opcional)', file), message, submit, back,
  ]);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    message.textContent = '';
    if (title.value.trim().length < 3) { message.textContent = 'Escribe un título de al menos 3 letras.'; title.focus(); return; }
    const starts = cityDateTimeToInstant(date.value, time.value);
    if (!starts || starts < new Date()) { message.textContent = 'Elige una fecha y hora futuras.'; date.focus(); return; }
    if (kind === 'artista' && !place.value.trim()) { message.textContent = 'Escribe dónde será.'; place.focus(); return; }
    const categoryValue = category.value === '__otra' ? custom.value.trim() : category.value;
    if (!categoryValue) { message.textContent = 'Escribe la categoría.'; custom.focus(); return; }
    submit.disabled = true;
    try {
      const image = file.files[0] ? await (await fetch(await readImage(file.files[0], 1280, false))).blob() : null;
      const fields = { title: title.value.trim(), starts_at: starts.toISOString(), place: place.value.trim(), price: price.value.trim(), category: categoryValue, description: description.value.trim() };
      if (editing) await updateEvent(editing, fields);
      else await createEvent(kind, profile.id, fields, image);
      const result = editing ? 'Cambios guardados.' : 'Evento publicado.';
      resetEditor(); announce(result); await paint(); message.textContent = result;
    } catch (error) {
      message.textContent = 'No pudimos guardar el evento. Actualiza la página y revisa los datos.';
    }
    submit.disabled = false;
  });
  openDialog('event-dialog', `Eventos de ${profile.name}`, [el('h2', { text: `Eventos de ${profile.name}` }), incomingInvitations(profile), list, formTitle, form]);
  paint();
}

function profileCard(profile) {
  const published = profile.status === 'published';
  const href = profile.kind === 'foro' ? routes.foro(profile.slug) : routes.artista(profile.slug);
  const face = el('span', { className: 'hub-face' }, [avatar({ slug: profile.slug, name: profile.name || '?' })]);
  if (profile.avatarPath) publicUrl(profile.avatarPath).then((url) => { if (url) face.replaceChildren(avatar({ slug: profile.slug, name: profile.name, photo: url, draft: { avatar: { ...profile.data?.avatar, image: url } } })); }).catch(() => {});
  return el('article', { className: 'hub-card' }, [
    face,
    el('div', { className: 'hub-text' }, [el('span', { className: 'eyebrow', text: KIND_TITLE[profile.kind] }), el('h2', { text: profile.name || 'Sin nombre' }), el('p', { className: 'muted', text: published ? STATUS_LABELS.published : `${STATUS_LABELS[profile.status] || profile.status}. Podrás publicar eventos cuando se apruebe.` })]),
    el('div', { className: 'hub-actions' }, [
      published ? el('a', { className: 'button', href, text: 'Ver perfil' }) : null,
      el('a', { className: 'button secondary', href: `${routes.perfil}?tipo=${profile.kind}&id=${profile.id}`, text: 'Editar' }),
      published ? el('button', { type: 'button', className: 'button secondary', text: 'Eventos', onclick: () => eventsDialog(profile) }) : null,
    ]),
  ]);
}

export function renderProfileHub(profiles) {
  const add = ['artista', 'foro'].filter((kind) => profiles.filter((p) => p.kind === kind).length < MAX_PER_KIND)
    .map((kind) => el('a', { className: 'button ghost', href: `${routes.perfil}?tipo=${kind}`, text: kind === 'foro' ? 'Crear otro foro' : 'Crear otro perfil de artista' }));
  return el('main', { id: 'contenido', className: 'app-page profile-hub-page' }, [el('div', { className: 'app-wrap' }, [
    el('header', { className: 'app-head' }, [el('div', {}, [el('span', { className: 'eyebrow', text: 'Mi perfil' }), el('h1', { text: 'Tus perfiles' })])]),
    el('div', { className: 'hub-list' }, profiles.map(profileCard)),
    el('div', { className: 'hub-add' }, add),
  ])]);
}
