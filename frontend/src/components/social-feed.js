import { agendaOnly } from '../config/edition.js';
import { socialAvailable, isMissingSocialSchema } from '../services/social-readiness.service.js';
import { postInteractions } from './social-account.js';
import { el, announce } from '../utils/dom.js';
import { routes } from '../config/routes.js';
import { getSession, isConfigured } from '../services/supabase.service.js';
import { creatorAccess, deletePost, getPost, listPosts, savePost } from '../services/posts.service.js';
import { isUuid, POST_MAX } from '../services/posts-logic.js';
import { readImage } from './profile-kit.js';
import { openDialog, storiesRow } from './stories.js';
import { socialEventPicker } from './social-event-picker.js';

const dateFormatter = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Mexico_City' });
const postUrl = (id) => new URL(routes.publicacion(id), window.location.origin).href;
const kindUrl = ({ kind, slug }) => kind === 'foro' ? routes.foro(slug) : routes.artista(slug);
const artistLabel = (kind) => kind === 'foro' ? 'Foro' : 'Artista';

function field(label, control) {
  return el('div', { className: 'pe-field' }, [el('label', { htmlFor: control.id, text: label }), control]);
}

function status(title, copy, actions = []) {
  return el('div', { className: 'empty-state' }, [el('h2', { text: title }), el('p', { className: 'muted', text: copy }), ...actions]);
}

function selectProfile(profiles) {
  return el('select', { id: 'post-profile', required: true }, profiles.map((p) => el('option', { value: p.id, text: `${p.name} · ${artistLabel(p.kind)}` })));
}

async function sharePost(post) {
  const url = postUrl(post.id);
  if (navigator.share) {
    try { await navigator.share({ title: `${post.author.name} en Cuicoyan`, url }); return; }
    catch (error) { if (error?.name === 'AbortError') return; }
  }
  try {
    await navigator.clipboard.writeText(url);
    announce('Enlace copiado.');
  } catch {
    const input = el('input', { id: 'post-share-url', type: 'url', value: url, readOnly: true });
    openDialog('post-share', 'Compartir publicación', [el('h2', { text: 'Compartir publicación' }), field('Copia este enlace', input)]);
    input.focus(); input.select();
  }
}

function compose(profiles, post = null, refresh) {
  const profile = post ? null : selectProfile(profiles);
  const body = el('textarea', { id: 'post-body', required: true, maxLength: POST_MAX, rows: 5, value: post?.body || '', placeholder: 'Comparte algo con la comunidad cultural…' });
  const attach = el('input', { id: 'post-photo', type: 'file', accept: 'image/jpeg,image/png,image/webp' });
  const remove = el('input', { id: 'post-remove-photo', type: 'checkbox' });
  const photoNote = el('small', { className: 'muted', text: 'Foto opcional: JPG, PNG o WebP. Usa solo material que puedas publicar.' });
  const preview = el('img', { className: 'post-preview-photo', src: post?.imageUrl || undefined, alt: 'Vista previa de la foto adjunta', hidden: !post?.imageUrl });
  const picker = socialEventPicker('post-event', post?.event);
  const message = el('p', { className: 'form-error', attrs: { role: 'alert' } });
  const submit = el('button', { type: 'submit', className: 'button', text: post ? 'Guardar cambios' : 'Publicar' });
  let photo = null; let attempt = 0; let submitting = false;

  function showPreview(url) { preview.hidden = !url; if (url) preview.src = url; else preview.removeAttribute('src'); }
  remove.addEventListener('change', () => {
    if (remove.checked) { ++attempt; photo = null; attach.value = ''; }
    showPreview(!remove.checked ? post?.imageUrl : '');
    if (!submitting) submit.disabled = false;
  });

  attach.addEventListener('change', async () => {
    const change = ++attempt;
    const file = attach.files[0];
    photo = null;
    message.textContent = '';
    showPreview(remove.checked ? '' : post?.imageUrl);
    if (!file) { submit.disabled = false; return; }
    submit.disabled = true;
    try {
      const url = await readImage(file, 1360, false);
      const blob = await (await fetch(url)).blob();
      if (change !== attempt) return;
      photo = blob; remove.checked = false; showPreview(url);
    } catch {
      if (change !== attempt) return;
      attach.value = ''; message.textContent = 'No pudimos preparar la foto. Elige un JPG, PNG o WebP.';
    } finally { if (change === attempt && !submitting) submit.disabled = false; }
  });

  const form = el('form', { className: 'pe-form' }, [
    profile ? field('Publicar como', profile) : el('p', { className: 'muted', text: `Publicación de ${post.author.name}` }),
    field('Texto', body), field('Foto (opcional)', attach), photoNote, preview,
    post?.imagePath ? el('label', { className: 'post-remove-photo' }, [remove, 'Quitar foto adjunta']) : null,
    picker.field, message, submit,
  ]);
  const title = post ? 'Editar publicación' : 'Nueva publicación';
  const dialog = openDialog('post-compose', title, [el('h2', { text: title }), form]);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (submitting) return;
    submitting = true; submit.disabled = true; message.textContent = '';
    try {
      await savePost({ author: profiles.find((p) => p.id === profile?.value), body: body.value, eventId: picker.value(), photo, old: post, removePhoto: remove.checked });
      if (dialog.open) dialog.close();
      announce(post ? 'Cambios guardados.' : 'Publicación creada.');
      refresh();
    } catch (err) {
      message.textContent = err instanceof Error && err.message.startsWith('Escribe una publicación')
        ? err.message : 'No pudimos guardar la publicación. Revisa tu conexión y vuelve a intentar.';
    } finally { submitting = false; submit.disabled = false; }
  });
  body.focus();
}

function askToDelete(post, refresh, message) {
  const remove = el('button', { type: 'button', className: 'button', text: 'Eliminar publicación', onclick: async () => {
    remove.disabled = true;
    try {
      await deletePost(post); dialog.close(); announce('Publicación eliminada.'); refresh();
    } catch {
      dialog.close(); message.textContent = 'No pudimos eliminar la publicación. Inténtalo de nuevo.';
    }
  } });
  const dialog = openDialog('post-delete', 'Confirmar eliminación', [
    el('h2', { text: '¿Eliminar esta publicación?' }),
    el('p', { text: 'Dejará de verse en Cuicoyan y su enlace dejará de funcionar.' }),
    el('div', { className: 'post-actions' }, [el('button', { type: 'button', className: 'button secondary', text: 'Cancelar', onclick: () => dialog.close() }), remove]),
  ]);
}

export function postCard(post, { profiles = [], refresh = () => {} } = {}) {
  const owns = profiles.some((p) => p.id === post.author.id && p.kind === post.author.kind);
  const date = el('time', { dateTime: post.createdAt, text: dateFormatter.format(new Date(post.createdAt)) });
  const feedback = el('p', { className: 'form-error', attrs: { role: 'alert' } });
  return el('article', { className: 'post-card', id: `publicacion-${post.id}`, attrs: { 'aria-label': `Publicación de ${post.author.name}` } }, [
    el('header', { className: 'post-byline' }, [
      el('a', { className: 'post-author', href: kindUrl(post.author), text: post.author.name }),
      el('span', { className: 'muted post-meta' }, [
        artistLabel(post.author.kind), ' · ', el('a', { href: routes.publicacion(post.id) }, [date]), post.edited ? ' · Editada' : null,
      ]),
    ]),
    el('p', { className: 'post-body', text: post.body }),
    post.imageUrl ? el('img', { className: 'post-photo', src: post.imageUrl, loading: 'lazy', decoding: 'async', alt: `Foto adjunta de ${post.author.name}` }) : null,
    post.event ? el('a', { className: 'post-event-link', href: routes.evento(`evento-${post.event.id}`), text: `Ver evento: ${post.event.title}` }) : null,
    el('div', { className: 'post-actions' }, [
      el('button', { type: 'button', className: 'button secondary', text: 'Compartir', onclick: () => sharePost(post) }),
      owns ? el('button', { type: 'button', className: 'button secondary', text: 'Editar', onclick: () => compose(profiles, post, refresh) }) : null,
      owns ? el('button', { type: 'button', className: 'button ghost', text: 'Eliminar', onclick: () => askToDelete(post, refresh, feedback) }) : null,
    ]),
    postInteractions(post.id), feedback,
  ]);
}

export function communityStories(artists, venues, { fromHome = true } = {}) {
  const groups = [
    storiesRow('artista', artists, { activeOnly: true }),
    storiesRow('foro', venues, { activeOnly: true }),
  ];
  return el('section', { className: 'community-stories' }, [
    el('div', { className: 'community-stories-head' }, [
      el('div', {}, [el('span', { className: 'eyebrow', text: 'La escena en movimiento' }), el('h2', { text: 'Historias de la comunidad' })]),
      fromHome ? el('a', { className: 'button secondary', href: routes.comunidad, text: 'Ir a Comunidad' }) : null,
    ]),
    el('div', { className: 'community-story-rows' }, groups),
  ]);
}

export function profilePostsSection(kind, item) {
  if (agendaOnly) return null;
  const id = item.id?.replace(/^sb-/, '');
  if (item.isDemo || !isUuid(id)) return null;
  const args = { author: { kind, id } };
  const href = `${routes.comunidad}?tipo=${kind}&perfil=${id}`;
  const holder = el('section', { className: 'profile-block profile-posts' });
  const heading = el('div', { className: 'post-profile-head' }, [el('h2', { text: 'Publicaciones' }), el('a', { href, text: 'Ver todas' })]);
  const list = el('div', { className: 'post-list' }, [el('p', { className: 'muted', text: 'Cargando publicaciones…' })]);
  const repaint = async () => {
    try {
      const { posts } = await listPosts(args);
      list.replaceChildren(...(posts.length ? posts.slice(0, 3).map((post) => postCard(post)) : [el('p', { className: 'muted', text: 'Este perfil aún no tiene publicaciones.' })]));
    } catch { list.replaceChildren(el('p', { className: 'muted', text: 'No pudimos cargar las publicaciones.' })); }
  };
  holder.append(heading, list); void repaint();
  return holder;
}

async function followedIds() {
  // Contrato de la capa de cuenta. La importación perezosa deja el modo de lectura independiente.
  const service = await import('../services/social-account.service.js');
  return service.loadFollowedProfileIds();
}

export function renderCommunity(artists = [], venues = []) {
  const params = new URLSearchParams(window.location.search);
  const postId = params.get('publicacion') ?? params.get('post');
  const following = !postId && params.get('vista') === 'siguiendo';
  const profileId = params.get('perfil');
  const kind = params.get('tipo');
  const matching = (kind === 'artista' ? artists : venues).find((item) => item.id === `sb-${profileId}`);
  const author = isUuid(profileId) && ['artista', 'foro'].includes(kind) ? { id: profileId, kind } : null;
  const heading = postId ? 'Publicación' : author && matching ? `Publicaciones de ${matching.name}` : 'Comunidad';
  const toolbar = el('div', { className: 'community-controls' });
  const list = el('div', { className: 'post-list' });
  const footer = el('div', { className: 'community-more' });
  const feedback = el('p', { className: 'sr-only', attrs: { 'aria-live': 'polite' } });
  const mount = el('main', { id: 'contenido', className: 'community-page', attrs: { 'aria-labelledby': 'community-title' } }, [
    el('header', { className: 'community-hero' }, [
      el('span', { className: 'eyebrow', text: 'Cuicoyan · CDMX' }),
      el('h1', { id: 'community-title', text: heading }),
      !postId && !author ? el('p', { className: 'muted', text: 'Lo que comparten los artistas y foros de la ciudad.' }) : null,
    ]),
    postId || author ? el('a', { href: routes.comunidad, text: '← Volver a Comunidad' }) : communityStories(artists, venues, { fromHome: false }),
    toolbar, list, footer, feedback,
  ]);
  document.querySelector('#app').replaceWith(mount);
  let epoch = 0, profiles = [];

  const tab = (href, text, selected) => el('a', { className: 'community-view', href, text, attrs: selected ? { 'aria-current': 'page' } : {} });
  function paintToolbar() {
    toolbar.replaceChildren(
      !postId && !author ? el('nav', { className: 'community-views', attrs: { 'aria-label': 'Vistas de la comunidad' } }, [
        tab(routes.comunidad, 'Explorar', !following), tab(`${routes.comunidad}?vista=siguiendo`, 'Siguiendo', following),
      ]) : '',
      profiles.length && !postId && !author ? el('button', { type: 'button', className: 'button', text: 'Crear publicación', onclick: () => compose(profiles, null, paint) }) : '',
    );
  }

  async function paint() {
    const version = ++epoch;
    const current = () => version === epoch && mount.isConnected;
    const retry = el('button', { type: 'button', className: 'button secondary', text: 'Reintentar', onclick: () => paint() });
    paintToolbar();
    footer.replaceChildren();
    if (!isConfigured()) {
      list.replaceChildren(status('Comunidad no disponible', 'La agenda y el mapa siguen disponibles.', [el('a', { className: 'button secondary', href: routes.eventos, text: 'Ver agenda' })]));
      return;
    }
    list.replaceChildren(el('p', { className: 'muted', text: 'Cargando publicaciones…', attrs: { role: 'status' } }));
    const access = creatorAccess().catch(() => []);
    try {
      const available = await socialAvailable();
      if (!current()) return;
      if (!available) {
        profiles = []; paintToolbar();
        list.replaceChildren(status('Comunidad en preparación', 'Las publicaciones y el seguimiento se habilitarán al conectar la nueva versión del servicio.', [el('a',{className:'button secondary',href:routes.eventos,text:'Ver agenda'})]));
        return;
      }
      const session = following ? await getSession() : null;
      if (!current()) return;
      if (following && !session) {
        list.replaceChildren(status('Sigue a tus artistas y foros', 'Inicia sesión para tener sus publicaciones en un solo lugar.', [el('a', { className: 'button', href: routes.cuenta, text: 'Ir a mi cuenta' })]));
        return;
      }
      const followed = following ? await followedIds() : null;
      if (!current()) return;
      if (following && !followed.size) {
        const owned = await access;
        if (!current()) return;
        profiles = owned;
        paintToolbar();
        list.replaceChildren(status('Aún no sigues a nadie', 'Encuentra un artista o foro que te interese y elige Seguir.', [el('a', { className: 'button secondary', href: routes.artistas, text: 'Ver artistas' }), ' ', el('a', { className: 'button secondary', href: routes.foros, text: 'Ver foros' })]));
        return;
      }
      if (postId) {
        const [post, owned] = await Promise.all([getPost(postId), access]);
        if (!current()) return;
        profiles = owned;
        list.replaceChildren(post ? postCard(post, { profiles, refresh: paint }) : status('Publicación no disponible', 'Tal vez se eliminó o dejó de estar publicada.'));
        return;
      }
      const [{ posts, next }, owned] = await Promise.all([listPosts({ followed, author }), access]);
      if (!current()) return;
      profiles = owned;
      paintToolbar();
      const seen = new Set(posts.map((post) => post.id));
      list.replaceChildren(...(posts.length ? posts.map((post) => postCard(post, { profiles, refresh: paint })) : [
        status('Aún no hay publicaciones', following ? 'Las novedades de los perfiles que sigues aparecerán aquí.' : 'Cuando un artista o foro publique, lo verás aquí.'),
      ]));
      function loadMore(offset) {
        if (offset === null) { footer.replaceChildren(); return; }
        const button = el('button', { type: 'button', className: 'button secondary', text: 'Ver más publicaciones', onclick: async () => {
          button.disabled = true; footer.querySelector('.form-error')?.remove();
          try {
            const page = await listPosts({ offset, followed, author });
            if (!current()) return;
            const fresh = page.posts.filter((post) => !seen.has(post.id));
            for (const post of fresh) { seen.add(post.id); list.append(postCard(post, { profiles, refresh: paint })); }
            loadMore(page.next);
            feedback.textContent = fresh.length ? `${fresh.length} publicaciones más cargadas.` : 'No hay más publicaciones nuevas.';
            if (fresh.length) {
              const first = document.getElementById(`publicacion-${fresh[0].id}`);
              first?.setAttribute('tabindex', '-1'); first?.focus();
            }
          } catch {
            if (!current()) return;
            footer.append(el('p', { className: 'form-error', text: 'No pudimos cargar más publicaciones.', attrs: { role: 'alert' } }));
            button.disabled = false;
          }
        } });
        footer.replaceChildren(button);
      }
      loadMore(next);
    } catch(error) {
      if (isMissingSocialSchema(error)) {
        if (!current()) return;
        profiles = []; paintToolbar();
        list.replaceChildren(status('Comunidad en preparación','Estamos habilitando el servicio de publicaciones y perfiles.'));
        return;
      }
      const owned = await access;
      if (!current()) return;
      profiles = owned; paintToolbar();
      list.replaceChildren(status('No pudimos cargar la comunidad', 'Revisa tu conexión e inténtalo de nuevo.', [retry]));
    }
  }
  const onFollow = () => {
    if (!mount.isConnected) { window.removeEventListener('cuicoyan:follows-change', onFollow); return; }
    if (following) void paint();
  };
  window.addEventListener('cuicoyan:follows-change', onFollow);
  void paint();
}
