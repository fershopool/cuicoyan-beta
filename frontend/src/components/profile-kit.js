// Piezas comunes de los editores de perfil (artista y foro): hero con portada/foto, kit de campos y armazón del editor.
import { el, $, announce } from '../utils/dom.js';
import { icon } from './icons.js';
import { avatar } from './cards.js';
import { COVER_TONES, FONTS, SOCIALS, MAX_CATEGORIES, categoryValue, normalizeDraft, saveDraft, removeDraft } from '../services/profile-draft.service.js';

export const PALETTE = ['#E91662', '#8A3FFC', '#009BA5', '#E96F00', '#0B7A55', '#1766B3'];
export const get = (o, p) => p.split('.').reduce((x, k) => x?.[k], o);
export const set = (o, p, v) => { const k = p.split('.'); const last = k.pop(); k.reduce((x, i) => x[i], o)[last] = v; };
export const clone = (o) => JSON.parse(JSON.stringify(o));

// Validaciones (devuelven el mensaje de error o '').
export const required = (label) => (v) => (String(v || '').trim() ? '' : `${label} es obligatorio.`);
export const urlOk = (v) => { if (!v) return ''; try { return /^https?:$/.test(new URL(v).protocol) ? '' : 'Usa una dirección que empiece con http:// o https://.'; } catch { return 'Escribe una dirección válida, por ejemplo https://ejemplo.mx.'; } };
export const emailOk = (v) => (!v || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? '' : 'Escribe un correo válido, por ejemplo nombre@dominio.mx.');
export const phoneOk = (v) => (!v || (/^\+?[\d\s().-]{7,20}$/.test(v) && v.replace(/\D/g, '').length >= 7) ? '' : 'Escribe un teléfono válido (7 a 15 dígitos).');
export const safeUrl = (v) => (v && urlOk(v) === '' ? v : '');

// Quita el margen transparente de un PNG para que la figura se vea grande donde se muestre.
function trimTransparent(canvas) {
  const { width, height } = canvas;
  const { data } = canvas.getContext('2d').getImageData(0, 0, width, height);
  let left = width; let top = height; let right = -1; let bottom = -1;
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    if (data[(y * width + x) * 4 + 3] <= 16) continue;
    left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = y;
  }
  if (right < 0) return canvas; // totalmente transparente: se deja igual
  const out = document.createElement('canvas');
  out.width = right - left + 1; out.height = bottom - top + 1;
  out.getContext('2d').drawImage(canvas, left, top, out.width, out.height, 0, 0, out.width, out.height);
  return out;
}

// Reduce la imagen elegida para que quepa en el almacenamiento del navegador.
// keepAlpha: con PNG/WebP/GIF exporta PNG para conservar la transparencia (JPEG pintaría de negro lo transparente).
export function readImage(file, maxSide, square, keepAlpha = false) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const side = square ? Math.min(img.width, img.height) : null;
      const scale = Math.min(1, maxSide / (side || Math.max(img.width, img.height)));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round((square ? side : img.width) * scale); canvas.height = Math.round((square ? side : img.height) * scale);
      const sx = square ? (img.width - side) / 2 : 0; const sy = square ? (img.height - side) / 2 : 0;
      canvas.getContext('2d').drawImage(img, sx, sy, square ? side : img.width, square ? side : img.height, 0, 0, canvas.width, canvas.height);
      const alpha = keepAlpha && /^image\/(png|webp|gif)$/.test(file.type);
      URL.revokeObjectURL(url); resolve(alpha ? trimTransparent(canvas).toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.84));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('No se pudo leer la imagen')); };
    img.src = url;
  });
}

const coverBackground = (c) => c.tone === 'custom' ? `linear-gradient(${c.angle}deg, ${c.c1}, ${c.c2})` : COVER_TONES[c.tone]?.[1] || COVER_TONES.aurora[1];

/** Portada + foto de perfil + textos. `update(draft)` repinta; se usa en la vista previa y en el perfil público. */
export function profileHero(record, draft, { editable = false, onPickCover, onPickAvatar, eyebrow, tags = (d) => [d.discipline, d.tagline] } = {}) {
  const cover = el('div', { className: 'pe-cover' }, [el('img', { className: 'pe-cover-img', alt: '', decoding: 'async' }), el('span', { className: 'pe-cover-pattern', attrs: { 'aria-hidden': 'true' } })]);
  const pick = (label, iconName, className, handler) => el('label', { className: `pe-pick ${className}` }, [icon(iconName, { size: 20 }), el('span', { text: label }), el('input', { type: 'file', accept: 'image/*', className: 'sr-only', onchange: (event) => { const file = event.target.files[0]; event.target.value = ''; if (file) handler(file); } })]);
  const face = el('span', { className: 'pe-avatar' });
  const kicker = el('span', { className: 'eyebrow', text: eyebrow || record.eyebrow || 'Artes vivas · CDMX' });
  const name = el('h1'); const line = el('p', { className: 'pe-tags' }); const short = el('p', { className: 'pe-short' });
  const node = el('section', { className: 'pe-hero' }, [
    el('div', { className: 'pe-cover-wrap' }, [cover, editable ? pick('Cambiar portada', 'image', 'pe-pick-cover', onPickCover) : null]),
    el('div', { className: 'pe-id' }, [el('div', { className: 'pe-avatar-wrap' }, [face, editable ? pick('Cambiar foto', 'plus', 'pe-pick-avatar', onPickAvatar) : null]), el('div', { className: 'pe-copy' }, [kicker, name, line, short])]),
  ]);
  function update(d) {
    node.style.setProperty('--pe-cover-h', `${d.cover.height}px`);
    node.style.setProperty('--pe-avatar', `${d.avatar.size}px`);
    node.style.setProperty('--pe-accent', d.accent);
    node.style.setProperty('--pe-font', FONTS[d.font]?.[1] || FONTS.moderna[1]);
    cover.style.background = coverBackground(d.cover);
    const image = $('.pe-cover-img', cover); image.hidden = !d.cover.image; if (d.cover.image) image.src = d.cover.image; else image.removeAttribute('src');
    cover.classList.toggle('no-pattern', !d.cover.pattern);
    node.dataset.shape = d.avatar.shape; node.dataset.ring = String(d.avatar.ring);
    node.dataset.avatarPos = d.avatar.position || 'left'; node.dataset.photo = String(!!d.avatar.image);
    node.dataset.avatarFull = String(!!(d.avatar.full && d.avatar.image));
    node.style.setProperty('--pe-avatar-fade', d.avatar.fade ?? 45);
    node.style.setProperty('--pe-avatar-glow', d.avatar.glow ?? 60);
    node.style.setProperty('--pe-aura', d.avatar.glowColor || d.accent);
    face.replaceChildren(d.avatar.image ? el('img', { className: 'avatar', src: d.avatar.image, alt: '' }) : avatar({ slug: record.slug, name: d.name || record.name || '?' }));
    name.textContent = d.name || 'Tu nombre';
    line.textContent = tags(d).filter(Boolean).join(' • ');
    short.textContent = d.bio;
  }
  update(draft);
  return { node, update };
}

/** Campos enlazados a `draft` por ruta ("cover.height"). `onChange` se llama tras cada cambio. */
export function formKit(draft, onChange) {
  const refreshers = []; const checks = []; let seq = 0;
  const changed = () => { refreshers.forEach((fn) => fn()); onChange(); };
  const uid = (path) => `pe-${path.replace(/\W+/g, '-')}-${seq++}`;
  const field = (label, control, wide, id, extra) => el('div', { className: `pe-field${wide ? ' wide' : ''}` }, [el('label', { htmlFor: id, text: label }), control, extra]);
  // Control suelto (input/textarea) sin etiqueta visible: para filas como los horarios.
  const control = (path, { area, max = 200, type = 'text', placeholder = '', rows = 4, inputmode, label } = {}) => {
    const c = el(area ? 'textarea' : 'input', { id: uid(path), name: path, maxLength: max, placeholder, ...(area ? { rows } : { type }) });
    if (inputmode) c.inputMode = inputmode;
    if (label) c.setAttribute('aria-label', label);
    c.value = get(draft, path) ?? '';
    c.addEventListener('input', () => { set(draft, path, c.value); changed(); });
    refreshers.push(() => { const v = get(draft, path) ?? ''; if (c.value !== String(v)) c.value = v; });
    return c;
  };
  // `check` bloquea el guardado; `warn` solo advierte.
  const text = (path, label, { check, warn, wide, area, ...rest } = {}) => {
    const c = control(path, { area, ...rest });
    const out = el('small', { className: 'pe-err', id: `${c.id}-err`, attrs: { role: 'alert' } });
    c.setAttribute('aria-describedby', out.id);
    if (check || warn) {
      let touched = false;
      const run = () => { touched = true; const v = get(draft, path); const err = check?.(v, draft) || ''; const note = err ? '' : (warn?.(v, draft) || ''); out.textContent = err || note; out.classList.toggle('warn', !!note); c.setAttribute('aria-invalid', String(!!err)); return !!err; };
      checks.push({ run, control: c }); c.addEventListener('blur', run); refreshers.push(() => { if (touched) run(); });
    }
    return field(label, c, wide || area, c.id, out);
  };
  const range = (path, label, min, max, unit = 'px', step = 2) => {
    const out = el('output'); const c = el('input', { id: uid(path), type: 'range', min, max, step, name: path });
    const sync = () => { c.value = get(draft, path); out.textContent = `${c.value}${unit}`; };
    c.addEventListener('input', () => { set(draft, path, Number(c.value)); changed(); });
    refreshers.push(sync); sync();
    return field(label, el('span', { className: 'pe-range' }, [c, out]), false, c.id);
  };
  const select = (path, label, options, wide) => {
    const c = el('select', { id: uid(path), name: path }, options.map(([value, name]) => el('option', { value, text: name })));
    c.value = get(draft, path); c.addEventListener('change', () => { set(draft, path, c.value); changed(); });
    refreshers.push(() => { c.value = get(draft, path); });
    return field(label, c, wide, c.id);
  };
  const toggle = (path, label) => {
    const c = el('input', { type: 'checkbox', name: path }); c.checked = !!get(draft, path);
    c.addEventListener('change', () => { set(draft, path, c.checked); changed(); });
    refreshers.push(() => { c.checked = !!get(draft, path); });
    return el('label', { className: 'pe-toggle' }, [c, el('span', { text: label })]);
  };
  const color = (path, label) => { const c = el('input', { id: uid(path), type: 'color', name: path }); c.value = get(draft, path); c.addEventListener('input', () => { set(draft, path, c.value); changed(); }); refreshers.push(() => { c.value = get(draft, path); }); return field(label, c, false, c.id); };
  // Botones con aria-pressed: `items` = [[valor, etiqueta, estilo?, icono?]]
  const choices = (label, items, isOn, pick, className = '') => {
    const buttons = items.map(([value, name, style, iconName]) => { const b = el('button', { type: 'button', className: `pe-chip ${className}`, style: style || undefined, title: name, text: className === 'swatch' || iconName ? '' : name, attrs: { 'aria-label': name } }, iconName ? [icon(iconName, { size: 22 })] : []); b.addEventListener('click', () => { pick(value); changed(); }); return [value, b]; });
    const sync = () => buttons.forEach(([value, b]) => b.setAttribute('aria-pressed', String(isOn(value))));
    refreshers.push(sync); sync();
    return el('div', { className: 'pe-field wide', attrs: { role: 'group', 'aria-label': label } }, [el('span', { className: 'pe-label', text: label }), el('div', { className: 'pe-chips' }, buttons.map(([, b]) => b))]);
  };
  // Casillas para una lista de opciones guardada como arreglo de claves.
  const checkGroup = (path, label, items) => {
    const boxes = items.map(([value, name]) => { const c = el('input', { type: 'checkbox', value }); c.addEventListener('change', () => { const now = new Set(get(draft, path)); if (c.checked) now.add(value); else now.delete(value); set(draft, path, [...now]); changed(); }); return [value, c, name]; });
    refreshers.push(() => boxes.forEach(([value, c]) => { c.checked = get(draft, path).includes(value); }));
    return el('fieldset', { className: 'pe-field wide pe-checks' }, [el('legend', { text: label }), el('div', { className: 'pe-checkgrid' }, boxes.map(([, c, name]) => el('label', { className: 'pe-toggle' }, [c, el('span', { text: name })])))]);
  };
  // Campo «escribe la tuya»: Enter o botón entregan la categoría ya normalizada.
  const addOwn = (label, add) => {
    const input = el('input', { id: uid('own'), type: 'text', maxLength: 40, placeholder: 'Escribe la tuya y pulsa Agregar' });
    const submit = () => { const value = categoryValue(input.value); if (!value) return; add(value); input.value = ''; changed(); };
    input.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); submit(); } });
    return field(label, el('span', { className: 'pe-own' }, [input, el('button', { type: 'button', className: 'button secondary', text: 'Agregar', onclick: submit })]), true, input.id);
  };
  // Chips del catálogo más las propias (guardadas como arreglo en `path`); tocar una elegida la quita.
  const tags = (path, label, options) => {
    const chips = el('div', { className: 'pe-chips' });
    const toggleTag = (value) => { const now = get(draft, path); set(draft, path, now.includes(value) ? now.filter((v) => v !== value) : [...now, value].slice(0, MAX_CATEGORIES)); };
    refreshers.push(() => {
      const own = get(draft, path).filter((v) => !options.some(([value]) => value === v)).map((v) => [v, v]);
      const focused = chips.contains(document.activeElement) ? document.activeElement.dataset.value : null;
      chips.replaceChildren(...[...options, ...own].map(([value, name]) => el('button', { type: 'button', className: 'pe-chip', text: name, dataset: { value }, attrs: { 'aria-pressed': String(get(draft, path).includes(value)) }, onclick: () => { toggleTag(value); changed(); } })));
      if (focused) [...chips.children].find((b) => b.dataset.value === focused)?.focus();
    });
    return el('div', { className: 'pe-field wide', attrs: { role: 'group', 'aria-label': label } }, [el('span', { className: 'pe-label', text: label }), chips, addOwn('Otra categoría', (v) => { if (!get(draft, path).includes(v)) toggleTag(v); })]);
  };
  const card = (iconName, title, body, hint) => el('section', { className: 'pe-card' }, [el('div', { className: 'block-title' }, [el('h2', {}, [icon(iconName, { size: 24 }), title])]), hint ? el('p', { className: 'muted pe-hint', text: hint }) : null, el('div', { className: 'pe-grid' }, body)]);
  const validate = () => checks.filter(({ run }) => run()).map(({ control: c }) => c)[0] || null;
  return { draft, refreshers, changed, field, control, text, range, select, toggle, color, choices, addOwn, tags, checkGroup, card, validate };
}

export const socialFields = (kit) => SOCIALS.map(([id, name, placeholder]) => kit.text(`social.${id}`, name, { placeholder }));

/** Tarjetas «Portada y foto» y «Estilo», iguales en artista y foro. */
export function lookCards(kit, draft) {
  const { text, range, select, toggle, color, choices, card, changed } = kit;
  const customRow = el('div', { className: 'pe-grid pe-custom wide' }, [color('cover.c1', 'Color inicial'), color('cover.c2', 'Color final'), range('cover.angle', 'Ángulo', 0, 360, '°')]);
  kit.refreshers.push(() => { customRow.hidden = draft.cover.tone !== 'custom'; });
  const clear = (label, apply) => { const b = el('button', { type: 'button', className: 'button secondary', text: label }); b.addEventListener('click', () => { apply(); changed(); }); return b; };
  const clearCover = clear('Quitar imagen de portada', () => { draft.cover.image = ''; });
  const clearAvatar = clear('Quitar foto de perfil', () => { draft.avatar.image = ''; });
  kit.refreshers.push(() => { clearCover.hidden = !draft.cover.image; clearAvatar.hidden = !draft.avatar.image; });
  // Solo aplica con foto: la opción aparece al subir una imagen.
  const fullBox = el('div', { className: 'wide pe-full' }, [toggle('avatar.full', 'Foto completa (sin recortar, se funde con la portada)'), el('p', { className: 'muted pe-hint', text: 'Funciona mejor con un PNG de fondo transparente: la figura sale de la portada.' })]);
  kit.refreshers.push(() => { fullBox.hidden = !draft.avatar.image; });
  // Ajustes de la foto completa: solo con foto y «Foto completa» activo.
  const fullTune = el('div', { className: 'wide pe-full pe-grid' }, [range('avatar.fade', 'Desvanecimiento de la foto', 0, 100, '%', 1), range('avatar.glow', 'Intensidad del aura', 0, 100, '%', 1), color('avatar.glowColor', 'Color del aura')]);
  kit.refreshers.push(() => { fullTune.hidden = !(draft.avatar.full && draft.avatar.image); });
  return [
    card('image', 'Portada y foto', [
      choices('Fondo de portada', Object.entries(COVER_TONES).map(([value, [name, css]]) => [value, name, css ? `background:${css}` : 'background:conic-gradient(#F21F6D,#FF9D2E,#00C7D4,#8A3FFC,#F21F6D)']), (v) => draft.cover.tone === v, (v) => { draft.cover.tone = v; }, 'swatch'),
      customRow, range('cover.height', 'Altura de la portada', 160, 380), toggle('cover.pattern', 'Mostrar patrón decorativo'), clearCover,
      range('avatar.size', 'Tamaño de la foto', 110, 240), select('avatar.shape', 'Forma de la foto', [['circle', 'Círculo'], ['blob', 'Orgánica'], ['square', 'Cuadrada']]), select('avatar.position', 'Posición de la foto', [['left', 'Izquierda'], ['center', 'Centro'], ['right', 'Derecha']]), toggle('avatar.ring', 'Aro de colores'), clearAvatar, fullBox, fullTune,
    ],'Usa los botones sobre la vista previa para subir tus imágenes.'),
    card('sparkles', 'Estilo', [choices('Color de acento', PALETTE.map((c) => [c, c, `background:${c}`]), (v) => draft.accent === v, (v) => { draft.accent = v; }, 'swatch'), color('accent', 'Color propio'), select('font', 'Tipografía del nombre', Object.entries(FONTS).map(([value, [name]]) => [value, name]))]),
  ];
}

/**
 * Armazón del editor: hero en vivo, tarjetas (`build(kit)`), barra de guardado, datos (exportar/importar/restablecer).
 * `slug` es la clave del borrador en el servicio; `record` el registro original.
 */
export function createEditor({ kind, slug, record, base, saved: stored, working, heroOptions, build, backHref, backLabel, heading, publicHref, switcher, remote, note, onRemoteSave, extraCards }) {
  let saved = stored || base;
  // `working`: cambios locales no enviados a la base (respaldo); se editan encima del último guardado.
  const draft = clone(working || saved);
  const replace = (next) => { Object.keys(draft).forEach((k) => delete draft[k]); Object.assign(draft, clone(next)); };
  let hero;
  const savebarStatus = el('span', { className: 'pe-status', attrs: { role: 'status' }, text: 'Sin cambios' });
  const saveButton = el('button', { className: 'button', type: 'submit', text: 'Guardar cambios', disabled: true });
  const discardButton = el('button', { className: 'button ghost', type: 'button', text: 'Descartar', disabled: true });
  const isDirty = () => JSON.stringify(draft) !== JSON.stringify(saved);
  const kit = formKit(draft, () => {
    hero.update(draft);
    const dirty = isDirty(); saveButton.disabled = discardButton.disabled = !dirty;
    savebarStatus.textContent = dirty ? 'Cambios sin guardar' : 'Sin cambios'; savebarStatus.classList.toggle('dirty', dirty);
  });
  const pickImage = (path, side, square, keepAlpha) => (file) => readImage(file, side, square, keepAlpha).then((src) => { set(draft, path, src); kit.changed(); }).catch((e) => announce(e.message));
  // La foto se guarda completa (sin recorte); el recorte cuadrado lo hace CSS (object-fit: cover) al mostrarla.
  hero = profileHero(record, draft, { ...heroOptions, editable: true, onPickCover: pickImage('cover.image', 1600, false), onPickAvatar: pickImage('avatar.image', 560, false, true) });

  const errorBox = el('p', { className: 'pe-error form-error', attrs: { role: 'alert' } });
  const button = (label, onclick, className = 'button secondary') => el('button', { type: 'button', className, text: label, onclick });
  const importInput = el('input', { type: 'file', accept: 'application/json,.json', className: 'sr-only', onchange: async (event) => {
    const file = event.target.files[0]; event.target.value = ''; if (!file) return; errorBox.textContent = '';
    try { const raw = JSON.parse(await file.text()); if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(); replace(normalizeDraft(kind, record, raw)); kit.changed(); announce('Borrador importado; revisa y guarda'); } catch { errorBox.textContent = 'El archivo no es un borrador JSON válido.'; }
  } });
  const dataCard = kit.card('settings', 'Datos', [
    el('div', { className: 'pe-account wide' }, [
      button('Exportar borrador (JSON)', () => { const link = el('a', { href: URL.createObjectURL(new Blob([JSON.stringify(draft, null, 2)], { type: 'application/json' })), download: `cuicoyan-${kind}-${slug}.json` }); document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(link.href), 1000); }),
      el('label', { className: 'button secondary' }, ['Importar borrador', importInput]),
      remote ? null : button('Restablecer a los datos originales', () => { if (!window.confirm('Se borrarán los cambios guardados de este registro y volverá a sus datos originales. ¿Continuar?')) return; removeDraft(kind, slug); saved = base; replace(base); kit.changed(); errorBox.textContent = ''; savebarStatus.textContent = 'Datos originales restablecidos'; announce('Datos originales restablecidos'); }, 'button ghost'),
    ]),
  ], 'Guarda una copia de tu perfil en un archivo o recupérala.');

  const form = el('form', { className: 'pe-form', attrs: { novalidate: '' } }, [...build(kit, draft), ...(extraCards || []), dataCard, errorBox, el('div', { className: 'pe-savebar' }, [savebarStatus, discardButton, saveButton])]);
  discardButton.addEventListener('click', () => { replace(saved); kit.changed(); errorBox.textContent = ''; announce('Cambios descartados'); });
  form.addEventListener('submit', async (event) => {
    event.preventDefault(); errorBox.textContent = '';
    const bad = kit.validate();
    if (bad) { errorBox.textContent = 'Revisa los campos marcados antes de guardar.'; bad.focus(); return; }
    saveButton.disabled = true;
    try {
      if (remote) {
        // Con sesión, la base es la fuente de verdad; si falla, la copia queda en este navegador.
        try { await onRemoteSave?.(draft); removeDraft(kind, slug); }
        catch (error) { if (!saveDraft(kind, slug, draft)) throw new Error('No se pudo guardar ni en la base ni en este navegador. Inténtalo de nuevo.'); throw new Error(`${error.message || 'No se pudo guardar el perfil.'} Guardamos una copia en este navegador.`); }
      } else if (!saveDraft(kind, slug, draft)) throw new Error('No se pudo guardar: las imágenes pesan demasiado para este navegador. Quita o reduce fotos e inténtalo de nuevo.');
      saved = clone(draft); kit.changed(); savebarStatus.textContent = 'Guardado ✓'; announce('Perfil guardado');
    } catch (error) {
      // El motivo se ve en la barra de guardado, que siempre está a la vista (el cuadro del formulario queda al final).
      errorBox.textContent = error.message || 'No se pudo guardar el perfil.'; saveButton.disabled = false;
      savebarStatus.textContent = errorBox.textContent; savebarStatus.classList.add('dirty');
    }
  });
  window.addEventListener('beforeunload', (event) => { if (isDirty()) { event.preventDefault(); event.returnValue = ''; } });
  kit.changed();

  return el('main', { id: 'contenido', className: 'app-page profile-edit-page' }, [el('div', { className: 'app-wrap' }, [
    el('a', { className: 'back-link', href: backHref }, [icon('back', { size: 24 }), el('span', { text: backLabel || 'Regresar' })]),
    el('header', { className: 'app-head' }, [el('div', {}, [el('span', { className: 'eyebrow', text: heading.eyebrow }), el('h1', { text: heading.title })]), el('div', { className: 'pe-head-actions' }, [remote ? null : el('span', { className: 'badge', text: 'Modo demostración' }), publicHref ? el('a', { className: 'button secondary', href: publicHref }, ['Ver perfil público', icon('external', { size: 18 })]) : null])]),
    switcher || null,
    hero.node,
    note || null,
    form,
  ])]);
}
