import { mexicoStates } from '../data/mexico-states.js';
import { el } from '../utils/dom.js';

const ns = 'http://www.w3.org/2000/svg';
const nationBox = '0 0 810 530';

export const stateId = (value) => {
  const id = /^\d{1,2}$/.test(String(value)) ? String(value).padStart(2, '0') : '';
  return mexicoStates.some((state) => state.id === id) ? id : '';
};

export function nationalMap(initial, onState) {
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Mapa de las 32 entidades federativas de México. Usa el selector para navegar con teclado.');
  svg.setAttribute('style', 'display:block;width:100%;height:clamp(250px,56vw,470px);background:var(--map-national-water,#e1eff3);border:1px solid #7e9da3;border-radius:16px;');
  const select = el('select', { id: 'map-state', style: 'max-width:100%;min-height:44px;padding:.55rem;border:1px solid currentColor;border-radius:.65rem;background:Canvas;color:CanvasText' }, [
    el('option', { value: '', text: 'Todo México' }),
    ...mexicoStates.slice().sort((a, b) => a.name.localeCompare(b.name, 'es-MX')).map((state) => el('option', { value: state.id, text: state.name })),
  ]);
  const paths = new Map();
  for (const state of mexicoStates) {
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', state.path);
    path.setAttribute('fill-rule', 'evenodd');
    path.setAttribute('stroke', '#38535a');
    path.setAttribute('vector-effect', 'non-scaling-stroke');
    path.setAttribute('stroke-width', '0.85');
    path.style.cursor = 'pointer';
    const label = document.createElementNS(ns, 'title');
    label.textContent = state.name;
    path.append(label);
    path.addEventListener('click', () => paint(state.id));
    paths.set(state.id, path);
    svg.append(path);
  }
  function paint(id) {
    select.value = id;
    const state = mexicoStates.find((candidate) => candidate.id === id);
    svg.setAttribute('viewBox', state ? (() => {
      const [x, y, w, h] = state.bounds;
      const pad = Math.max(w, h) * 0.26 + 4;
      return [x-pad, y-pad, w+pad*2, h+pad*2].join(' ');
    })() : nationBox);
    for (const [key, path] of paths) path.setAttribute('fill', key === id ? '#158060' : key === '09' ? '#66bb9d' : '#f3f1df');
    onState(state);
  }
  select.addEventListener('change', () => paint(select.value));
  const component = el('section', { attrs: { 'aria-label': 'Cobertura nacional' } }, [
    el('div', { style:'display:flex;flex-wrap:wrap;align-items:center;gap:.65rem;margin:0 0 .8rem' }, [
      el('label', { htmlFor: 'map-state', text: 'Entidad federativa' }), select,
    ]),
    svg,
    el('p', { className: 'muted' }, ['Límites: INEGI vía ', el('a', { href: 'https://www.geoboundaries.org/api/current/gbOpen/MEX/ADM1/', text: 'geoBoundaries' }), ' · ', el('a', { href: 'https://creativecommons.org/licenses/by/3.0/igo/', text: 'CC BY 3.0 IGO' }), '. Geometría simplificada para navegación.']),
  ]);
  return { component, draw: () => paint(initial) };
}
