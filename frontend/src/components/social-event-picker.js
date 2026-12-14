import { el } from '../utils/dom.js';
import { listLinkableEvents } from '../services/posts.service.js';

export function socialEventPicker(id, selected = null) {
  const option = (value, text) => el('option', { value, text });
  const choices = el('select', { id, disabled: true }, [option('', 'Sin evento vinculado')]);
  const note = el('small', { className: 'muted', text: 'Buscando próximos eventos…', attrs: { role: 'status' } });
  if (selected) {
    choices.append(option(selected.id, selected.title));
    choices.value = selected.id;
  }
  void listLinkableEvents().then((items) => {
    const current = choices.value;
    choices.append(...items.filter((item) => item.id !== selected?.id).map((item) => option(item.id, item.title)));
    choices.value = current;
    choices.disabled = false;
    note.textContent = '';
  }).catch(() => {
    choices.disabled = !selected;
    note.textContent = 'No pudimos cargar los eventos. Puedes continuar sin agregar uno.';
  });
  return {
    field: el('div', { className: 'pe-field' }, [el('label', { htmlFor: id, text: 'Vincular evento (opcional)' }), choices, note]),
    value: () => choices.value,
  };
}
