import { agendaOnly } from '../config/edition.js';
// Fila de historias de Artistas y Foros: aro encendido = historia activa; visor y formulario con <dialog> nativo.
import { el, announce } from '../utils/dom.js';
import { routes } from '../config/routes.js';
import { icon } from './icons.js';
import { avatar } from './cards.js';
import { readImage } from './profile-kit.js';
import { loadStories, myStoryAccess, createStory, deleteStory, storyImageUrl } from '../services/stories.service.js';
import { socialEventPicker } from './social-event-picker.js';
import { CAPTION_MAX } from '../services/stories-logic.js';

export function openDialog(className, label, children) {
  const dialog = el('dialog', { className: `story-dialog ${className}`, attrs: { 'aria-label': label } }, [
    el('button', { type: 'button', className: 'story-close', text: '×', attrs: { 'aria-label': 'Cerrar' }, onclick: () => dialog.close() }), ...children,
  ]);
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

function view(item, href, stories, canDelete, refresh) {
  const active = stories.filter((story) => Date.parse(story.expiresAt) > Date.now());
  if (!active.length) { announce('Esta historia ya venció.'); refresh(); return; }
  let index = 0;
  let expiry;
  const image = el('img', { className: 'story-image', alt: '', hidden: true });
  const caption = el('p', { className: 'story-caption' });
  const message = el('p', { className: 'muted', attrs: { role: 'status' } });
  const position = el('span', { className: 'story-position' });
  const eventLink = el('a', { className: 'button secondary', hidden: true });
  const move = (by) => { const next = index + by; if (next >= active.length) { dialog.close(); return; } index = Math.max(0, next); paint(); };
  const previous = el('button', { type: 'button', className: 'button secondary', text: 'Anterior', onclick: () => move(-1) });
  const next = el('button', { type: 'button', className: 'button', onclick: () => move(1) });
  function paint() {
    const story = active[index];
    clearTimeout(expiry);
    const remaining = Date.parse(story.expiresAt) - Date.now();
    if (remaining <= 0) { move(1); return; }
    expiry = setTimeout(() => move(1), remaining);
    image.hidden = true;
    image.removeAttribute('src');
    image.alt = story.caption || `Historia de ${item.name}`;
    caption.textContent = story.caption;
    message.textContent = 'Cargando imagen…';
    position.textContent = `${index + 1} de ${active.length}`;
    previous.disabled = index === 0;
    next.textContent = index + 1 === active.length ? 'Terminar' : 'Siguiente';
    if (story.event) {
      eventLink.href = routes.evento(`evento-${story.event.id}`);
      eventLink.textContent = `Ver evento: ${story.event.title}`;
    }
    eventLink.hidden = !story.event;
    void storyImageUrl(story).then((url) => {
      if (!dialog.open || active[index] !== story) return;
      if (!url) throw new Error('imagen-no-disponible');
      image.src = url; image.hidden = false; message.textContent = '';
    }).catch(() => {
      if (dialog.open && active[index] === story) message.textContent = 'No pudimos cargar la imagen.';
    });
  }
  const remove = el('button', { type: 'button', className: 'button secondary', text: 'Eliminar', onclick: async () => {
    if (!window.confirm('¿Eliminar esta historia?')) return;
    remove.disabled = true;
    try { await deleteStory(active[index]); dialog.close(); announce('Historia eliminada'); refresh(); }
    catch { message.textContent = 'No pudimos eliminar la historia. Inténtalo de nuevo.'; remove.disabled = false; }
  } });
  const dialog = openDialog('story-viewer', `Historias de ${item.name}`, [
    el('header', {}, [el('a', { href, text: item.name }), position]),
    image, caption, message, eventLink,
    el('div', { className: 'story-nav' }, [previous, canDelete ? remove : null, next]),
  ]);
  dialog.addEventListener('close', () => clearTimeout(expiry));
  image.addEventListener('click', () => move(1));
  image.addEventListener('error', () => { image.hidden = true; message.textContent = 'No pudimos cargar la imagen.'; });
  paint();
}

function compose(kind, profiles, refresh) {
  const select = el('select', { id: 'story-profile' }, profiles.map((p) => el('option', { value: p.id, text: p.name })));
  const file = el('input', { id: 'story-file', type: 'file', accept: 'image/*' });
  const caption = el('input', { id: 'story-caption', type: 'text', maxLength: CAPTION_MAX, placeholder: 'Texto opcional' });
  const preview = el('img', { className: 'story-image', alt: 'Vista previa de tu historia', hidden: true });
  const message = el('p', { className: 'form-error', attrs: { role: 'alert' } });
  const submit = el('button', { type: 'submit', className: 'button', text: 'Publicar historia' });
  const eventPicker = socialEventPicker('story-event');
  let picked = '';
  let photoRead = 0;
  file.addEventListener('change', async () => {
    const request = ++photoRead;
    message.textContent = ''; picked = ''; preview.hidden = true;
    if (!file.files[0]) { submit.disabled = false; return; }
    submit.disabled = true;
    try {
      const resized = await readImage(file.files[0], 1280, false);
      if (request !== photoRead) return;
      picked = resized; preview.src = picked; preview.hidden = false;
    } catch (error) { if (request === photoRead) message.textContent = error.message; }
    finally { if (request === photoRead) submit.disabled = false; }
  });
  const field = (label, control) => el('div', { className: 'pe-field' }, [el('label', { htmlFor: control.id, text: label }), control]);
  const form = el('form', { className: 'pe-form' }, [profiles.length > 1 ? field('Publicar como', select) : null, field('Foto', file), preview, field('Texto', caption), eventPicker.field, message, submit]);
  const dialog = openDialog('story-compose', 'Nueva historia', [el('h2', { text: 'Nueva historia' }), el('p', { className: 'muted', text: 'Se ve durante 24 horas.' }), form]);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!picked) { message.textContent = 'Elige una foto.'; return; }
    submit.disabled = true; message.textContent = '';
    try {
      const blob = await (await fetch(picked)).blob();
      await createStory(kind, select.value || profiles[0].id, blob, caption.value, eventPicker.value());
      dialog.close(); announce('Historia publicada'); refresh();
    } catch (error) {
      console.error('publicar historia', error);
      message.textContent = 'No pudimos publicar la historia. Revisa tu conexión e inténtalo de nuevo.';
      submit.disabled = false;
    }
  });
}

/** `items` = artistas o foros de la página; `kind` = 'artista' | 'foro'. */
export function storiesRow(kind, items, { activeOnly = false, onError = () => {} } = {}) {
  if (agendaOnly) return null;
  const row = el('div', { className: 'stories', attrs: { role: 'list', 'aria-label': 'Historias y perfiles' } });
  const hrefOf = (item) => (kind === 'foro' ? routes.foro(item.slug) : routes.artista(item.slug));
  const bubble = (item, stories, canDelete) => {
    const face = [el('span', { className: `story-ring${stories ? '' : ' seen'}` }, [avatar(item)]), el('span', { text: item.name.split(' ')[0] })];
    const node = stories
      ? el('button', { type: 'button', className: 'story', attrs: { 'aria-label': `Ver historias de ${item.name}` }, onclick: () => view(item, hrefOf(item), stories, canDelete, paint) }, face)
      : el('a', { className: 'story', href: hrefOf(item) }, face);
    return el('div', { attrs: { role: 'listitem' } }, [node]);
  };
  const render = (groups, access) => {
    const mine = new Set(access.profiles.map((p) => `sb-${p.id}`));
    const add = access.profiles.length ? el('div', { attrs: { role: 'listitem' } }, [el('button', { type: 'button', className: 'story', onclick: () => compose(kind, access.profiles, paint) }, [el('span', { className: 'story-ring story-add' }, [icon('plus', { size: 28 })]), el('span', { text: 'Tu historia' })])]) : null;
    const ordered = items.filter((item) => !activeOnly || groups.has(item.id)).sort((a, b) => Number(groups.has(b.id)) - Number(groups.has(a.id)));
    row.replaceChildren(...[add, ...ordered.map((item) => bubble(item, groups.get(item.id), access.admin || mine.has(item.id)))].filter(Boolean));
  };
  async function paint() {
    const access = myStoryAccess(kind);
    try { render(...await Promise.all([loadStories(kind), access])); }
    catch { render(new Map(), await access); onError(); }
  }
  render(new Map(), { profiles: [], admin: false });
  paint();
  return row;
}
