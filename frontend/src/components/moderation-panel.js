// Moderación para administradoras en /cuenta/: cambios a perfiles, eventos, historias, reportes y bajar contenido.
// Todo texto de la base va con textContent (helper `el`). Sin innerHTML.
import { el, announce } from '../utils/dom.js';
import { routes } from '../config/routes.js';
import { NOTE_MAX, summaryFields, formatDate, kindLabel } from '../services/profiles-admin-logic.js';
import { ITEM_TYPES, reasonLabel, validateReviewNote } from '../services/moderation-logic.js';
import {
  listPendingChanges, decideChange, listPendingContent, decideContent, deleteContent,
  listPublished, unpublishProfile, listOpenReports, resolveReport,
} from '../services/moderation.service.js';

let seq = 0;
const when = (value) => (value ? new Date(value).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Mexico_City' }) : '');
const notice = (text) => el('p', { className: 'notice', text, attrs: { role: 'alert' } });
const row = (label, value) => (value ? el('div', { className: 'admin-review-row' }, [el('dt', { text: label }), el('dd', {}, [value])]) : null);
const image = (url, alt) => (url ? el('img', { className: 'admin-review-photo', src: url, alt, loading: 'lazy', decoding: 'async', attrs: { referrerpolicy: 'no-referrer' } }) : null);

// Sección que carga su lista y se repinta tras cada decisión.
function section(id, title, intro, load, renderItem, empty) {
  const list = el('div', { className: 'admin-review-list', attrs: { 'aria-live': 'polite' } });
  const reload = async () => {
    list.replaceChildren(el('p', { className: 'muted', text: 'Cargando…' }));
    try {
      const { rows, ...context } = await load();
      list.replaceChildren(...(rows.length ? rows.map((item) => renderItem(item, context, reload)) : [el('p', { className: 'muted', text: empty })]));
    } catch (error) {
      console.error(title, error);
      list.replaceChildren(notice('No pudimos cargar esta lista. Si acabas de actualizar la app, confirma que las migraciones de Supabase estén aplicadas.'));
    }
  };
  reload();
  return el('section', { className: 'section-block admin-review', attrs: { 'aria-labelledby': id } }, [
    el('h2', { id, text: title }), intro ? el('p', { className: 'muted', text: intro }) : null, list,
  ]);
}

// Formulario de nota + botones. `actions`: [{ label, decision, run, confirm, secondary }].
function decisionForm(actions, reload, label = 'Nota para la persona (obligatoria para rechazar o bajar, mínimo 10 caracteres)') {
  const id = ++seq;
  const note = el('textarea', { id: `mod-note-${id}`, maxLength: NOTE_MAX, rows: 2 });
  const message = el('p', { className: 'muted admin-review-message', attrs: { role: 'status' } });
  const buttons = actions.map((action) => el('button', {
    className: action.secondary ? 'button secondary' : 'button', type: 'button', text: action.label,
    onclick: async () => {
      if (action.decision) {
        const check = validateReviewNote(action.decision, note.value);
        if (!check.ok) { message.textContent = check.error; return; }
      }
      if (action.confirm && !window.confirm(action.confirm)) return;
      buttons.forEach((button) => { button.disabled = true; });
      message.textContent = 'Guardando…';
      try { await action.run(note.value); announce(action.done || 'Listo'); await reload(); }
      catch (error) {
        console.error('moderación', error);
        message.textContent = 'No pudimos guardar. Inténtalo de nuevo.';
        buttons.forEach((button) => { button.disabled = false; });
      }
    },
  }));
  return el('div', { className: 'admin-review-form' }, [el('label', { htmlFor: `mod-note-${id}`, text: label }), note, el('div', { className: 'admin-review-actions' }, buttons), message]);
}

function changeCard(change, { mediaUrl }, reload) {
  const name = change.live?.name || change.name;
  const proposed = summaryFields(change);
  const current = summaryFields(change.live || {});
  const diff = (label, before, after) => (before !== after ? row(label, el('span', {}, [el('del', { text: before || '(vacío)' }), ' → ', el('ins', { text: after || '(vacío)' })])) : null);
  const href = change.live?.slug ? (change.kind === 'foro' ? routes.foro(change.live.slug) : routes.artista(change.live.slug)) : null;
  return el('article', { className: 'admin-review-card' }, [
    el('div', { className: 'admin-review-head' }, [el('h3', { text: name }), el('small', { className: 'muted', text: `${kindLabel(change.kind)} · cambios enviados ${formatDate(change.submitted_at) || 'sin fecha'}` })]),
    el('dl', { className: 'admin-review-data' }, [
      diff('Nombre', change.live?.name || '', change.name),
      diff('Presentación', current.bio, proposed.bio),
      diff('Disciplina y zona', current.place, proposed.place),
      diff('Redes', current.social.join(' · '), proposed.social.join(' · ')),
      diff('Web', current.website || '', proposed.website || ''),
      change.avatar_path !== change.live?.avatar_path ? row('Foto de perfil nueva', image(mediaUrl(change.avatar_path), `Foto de perfil propuesta para ${name}`) || 'Se quita la foto') : null,
      change.cover_path !== change.live?.cover_path ? row('Portada nueva', image(mediaUrl(change.cover_path), `Portada propuesta para ${name}`) || 'Se quita la portada') : null,
      JSON.stringify(change.data?.gallery || []) !== JSON.stringify(change.live?.data?.gallery || [])
        ? row('Galería propuesta', el('div', { className: 'admin-review-gallery' }, (change.data?.gallery || []).map((src, i) => image(src, `Foto ${i + 1} de la galería propuesta`))))
        : null,
    ]),
    href ? el('a', { className: 'button secondary', href, text: 'Ver versión publicada', attrs: { rel: 'noopener noreferrer' } }) : null,
    decisionForm([
      { label: 'Aprobar cambios', decision: 'published', confirm: `¿Publicar los cambios de «${name}»?`, done: 'Cambios publicados', run: (note) => decideChange(change.id, 'published', note) },
      { label: 'Rechazar cambios', decision: 'rejected', secondary: true, confirm: `¿Rechazar los cambios de «${name}»?`, done: 'Cambios rechazados', run: (note) => decideChange(change.id, 'rejected', note) },
    ], reload),
  ]);
}

function contentCard(table) {
  return (item, { mediaUrl }, reload) => {
    const isEvent = table === 'events';
    const title = isEvent ? item.title : `Historia de ${item.profileName}`;
    return el('article', { className: 'admin-review-card' }, [
      el('div', { className: 'admin-review-head' }, [el('h3', { text: title }), el('small', { className: 'muted', text: `${kindLabel(item.kind)}: ${item.profileName} · enviado ${formatDate(item.created_at) || 'sin fecha'}` })]),
      image(mediaUrl(item.image_path), isEvent ? `Imagen del evento ${item.title}` : title),
      el('dl', { className: 'admin-review-data' }, isEvent ? [
        row('Fecha', when(item.starts_at)), row('Lugar', item.place), row('Precio', item.price), row('Categoría', item.category), row('Descripción', item.description),
      ] : [row('Texto', item.caption)]),
      decisionForm([
        { label: 'Aprobar', decision: 'published', confirm: `¿Publicar «${title}»?`, done: 'Publicado', run: (note) => decideContent(table, item.id, 'published', note) },
        { label: 'Rechazar', decision: 'rejected', secondary: true, confirm: `¿Rechazar «${title}»?`, done: 'Rechazado', run: (note) => decideContent(table, item.id, 'rejected', note) },
      ], reload),
    ]);
  };
}

function reportCard(report, _context, reload) {
  const table = { evento: 'events', historia: 'stories' }[report.item_type];
  const kind = { artista: 'artista', foro: 'foro' }[report.item_type];
  const target = report.target;
  const href = report.item_type === 'evento' ? routes.evento(`evento-${report.item_id}`)
    : target?.slug ? (report.item_type === 'foro' ? routes.foro(target.slug) : routes.artista(target.slug)) : null;
  const label = target?.name || target?.title || 'Ya no existe o ya se bajó';
  const takedown = table
    ? { label: 'Bajar contenido', decision: 'rejected', confirm: '¿Bajar este contenido del sitio?', done: 'Contenido bajado', run: async (note) => { await decideContent(table, report.item_id, 'rejected', note); await resolveReport(report.id, note); } }
    : { label: 'Despublicar perfil', decision: 'rejected', confirm: '¿Despublicar este perfil? Quien lo creó verá tu nota.', done: 'Perfil despublicado', run: async (note) => { await unpublishProfile(kind, report.item_id, note); await resolveReport(report.id, note); } };
  return el('article', { className: 'admin-review-card' }, [
    el('div', { className: 'admin-review-head' }, [el('h3', { text: `${ITEM_TYPES[report.item_type] || 'Contenido'}: ${reasonLabel(report.reason)}` }), el('small', { className: 'muted', text: `Reportado ${formatDate(report.created_at) || 'sin fecha'}` })]),
    el('dl', { className: 'admin-review-data' }, [row('Contenido', label), row('Estado', target?.status ? ({ published: 'Publicado', rejected: 'Bajado o rechazado', pending: 'En revisión', draft: 'Borrador' }[target.status] || target.status) : ''), row('Detalle', report.details)]),
    href && target?.status === 'published' ? el('a', { className: 'button secondary', href, text: 'Abrir', attrs: { rel: 'noopener noreferrer' } }) : null,
    decisionForm([
      takedown,
      { label: 'Resolver sin cambios', secondary: true, done: 'Reporte resuelto', run: (note) => resolveReport(report.id, note) },
    ], reload, 'Nota (obligatoria para bajar contenido; quien lo publicó la verá)'),
  ]);
}

function publishedCard(item, _context, reload) {
  const isEvent = Boolean(item.title);
  const name = isEvent ? item.title : item.name;
  const href = isEvent ? routes.evento(`evento-${item.id}`) : item.kind === 'foro' ? routes.foro(item.slug) : routes.artista(item.slug);
  const actions = isEvent
    ? [
      { label: 'Bajar evento', decision: 'rejected', confirm: `¿Bajar «${name}» de la agenda?`, done: 'Evento bajado', run: (note) => decideContent('events', item.id, 'rejected', note) },
      { label: 'Borrar evento', secondary: true, confirm: `¿Borrar «${name}» para siempre?`, done: 'Evento borrado', run: () => deleteContent('events', item.id) },
    ]
    : [{ label: 'Despublicar perfil', decision: 'rejected', confirm: `¿Despublicar «${name}»? Quien lo creó verá tu nota.`, done: 'Perfil despublicado', run: (note) => unpublishProfile(item.kind, item.id, note) }];
  return el('article', { className: 'admin-review-card admin-published-card' }, [
    el('div', { className: 'admin-review-head' }, [el('h3', {}, [el('a', { href, text: name })]), el('small', { className: 'muted', text: isEvent ? `Evento · ${when(item.starts_at)}` : `${kindLabel(item.kind)} · publicado ${formatDate(item.published_at) || ''}` })]),
    decisionForm(actions, reload, 'Motivo (obligatorio para bajar o despublicar)'),
  ]);
}

export function moderationSections() {
  return [
    section('mod-changes', 'Cambios a perfiles publicados', 'Mientras decides, el sitio muestra la versión aprobada.', listPendingChanges, changeCard, 'No hay cambios pendientes.'),
    section('mod-events', 'Eventos por revisar', 'Un evento aparece en la agenda solo cuando lo apruebas.', () => listPendingContent('events'), contentCard('events'), 'No hay eventos pendientes.'),
    section('mod-stories', 'Historias por revisar', 'Al aprobarla, la historia se ve 24 horas.', () => listPendingContent('stories'), contentCard('stories'), 'No hay historias pendientes.'),
    section('mod-reports', 'Reportes abiertos', 'Reportes de la comunidad. Solo las administradoras los ven.', async () => ({ rows: await listOpenReports() }), reportCard, 'No hay reportes abiertos.'),
    section('mod-published', 'Bajar contenido publicado', 'Perfiles publicados y eventos próximos.', async () => { const { profiles, events } = await listPublished(); return { rows: [...profiles, ...events] }; }, publishedCard, 'No hay contenido publicado.'),
  ];
}
