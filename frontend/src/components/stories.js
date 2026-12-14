// Fila de historias de Artistas y Foros: aro encendido = historia activa; visor y formulario con <dialog> nativo.
import { el, announce } from '../utils/dom.js';
import { routes } from '../config/routes.js';
import { icon } from './icons.js';
import { avatar } from './cards.js';
import { readImage } from './profile-kit.js';
import { loadStories, myStoryAccess, createStory, deleteStory } from '../services/stories.service.js';
import { CAPTION_MAX } from '../services/stories-logic.js';
import { openReport } from './report-button.js';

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
  let index = 0;
  const image = el('img', { className: 'story-image', alt: '' });
  const caption = el('p', { className: 'story-caption' });
  const position = el('span', { className: 'story-position' });
  const move = (by) => { const next = index + by; if (next >= stories.length) { dialog.close(); return; } index = Math.max(0, next); paint(); };
  const paint = () => { const story = stories[index]; image.src = story.url; image.alt = story.caption || `Historia de ${item.name}`; caption.textContent = story.caption; position.textContent = `${index + 1} de ${stories.length}`; };
  const remove = el('button', { type: 'button', className: 'button secondary', text: 'Eliminar', onclick: async () => {
    if (!window.confirm('¿Eliminar esta historia?')) return;
    try { await deleteStory(stories[index].id); dialog.close(); announce('Historia eliminada'); refresh(); }
    catch { caption.textContent = 'No pudimos eliminar la historia. Inténtalo de nuevo.'; }
  } });
  const report = el('button', { type: 'button', className: 'button ghost', text: 'Reportar', onclick: () => { const { id } = stories[index]; dialog.close(); openReport({ itemType: 'historia', itemId: id }, `la historia de ${item.name}`); } });
  const dialog = openDialog('story-viewer', `Historias de ${item.name}`, [
    el('header', {}, [el('a', { href, text: item.name }), position]),
    image, caption,
    el('div', { className: 'story-nav' }, [el('button', { type: 'button', className: 'button secondary', text: 'Anterior', onclick: () => move(-1) }), canDelete ? remove : null, report, el('button', { type: 'button', className: 'button', text: 'Siguiente', onclick: () => move(1) })]),
  ]);
  image.addEventListener('click', () => move(1));
  paint();
}

function compose(kind, profiles, refresh) {
  const select = el('select', { id: 'story-profile' }, profiles.map((p) => el('option', { value: p.id, text: p.name })));
  const file = el('input', { id: 'story-file', type: 'file', accept: 'image/*' });
  const caption = el('input', { id: 'story-caption', type: 'text', maxLength: CAPTION_MAX, placeholder: 'Texto opcional' });
  const preview = el('img', { className: 'story-image', alt: 'Vista previa de tu historia', hidden: true });
  const message = el('p', { className: 'form-error', attrs: { role: 'alert' } });
  const submit = el('button', { type: 'submit', className: 'button', text: 'Enviar historia' });
  let picked = '';
  file.addEventListener('change', async () => {
    message.textContent = ''; picked = ''; preview.hidden = true;
    if (!file.files[0]) return;
    try { picked = await readImage(file.files[0], 1280, false); preview.src = picked; preview.hidden = false; } catch (error) { message.textContent = error.message; }
  });
  const field = (label, control) => el('div', { className: 'pe-field' }, [el('label', { htmlFor: control.id, text: label }), control]);
  const form = el('form', { className: 'pe-form' }, [profiles.length > 1 ? field('Publicar como', select) : null, field('Foto', file), preview, field('Texto', caption), message, submit]);
  const dialog = openDialog('story-compose', 'Nueva historia', [el('h2', { text: 'Nueva historia' }), el('p', { className: 'muted', text: 'La revisamos antes de publicarla. Se ve durante 24 horas desde que la aprobamos.' }), form]);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!picked) { message.textContent = 'Elige una foto.'; return; }
    submit.disabled = true; message.textContent = '';
    try {
      const blob = await (await fetch(picked)).blob();
      await createStory(kind, select.value || profiles[0].id, blob, caption.value);
      dialog.close(); announce('Historia enviada a revisión'); refresh();
    } catch (error) {
      console.error('publicar historia', error);
      message.textContent = `No pudimos publicar la historia (${String(error?.message || 'sin detalle').slice(0, 120)}).`;
      submit.disabled = false;
    }
  });
}

/** `items` = artistas o foros de la página; `kind` = 'artista' | 'foro'. */
export function storiesRow(kind, items) {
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
    const ordered = [...items].sort((a, b) => Number(groups.has(b.id)) - Number(groups.has(a.id)));
    row.replaceChildren(...[add, ...ordered.map((item) => bubble(item, groups.get(item.id), access.admin || mine.has(item.id)))].filter(Boolean));
  };
  async function paint() { render(...await Promise.all([loadStories(kind), myStoryAccess(kind)])); }
  render(new Map(), { profiles: [], admin: false });
  paint();
  return row;
}
