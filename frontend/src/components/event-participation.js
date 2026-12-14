import { hasEventNotice, noticeCount, EVENT_NOTICES_CHANGED, PLAN_NOTICES_ID } from '../services/event-notices.js';
import { isMissingSocialSchema } from '../services/social-readiness.service.js';
import { el, announce } from '../utils/dom.js';
import { routes } from '../config/routes.js';
import { EVENT_TIME_ZONE } from '../utils/cdmx-calendar.js';
import { getSession } from '../services/supabase.service.js';
import { getArtists, getVenues } from '../services/content.service.js';
import { myPlans, setPlan, listInvitations, answerInvitation, inviteProfile } from '../services/events.service.js';

const when = (value) => new Date(value).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short', timeZone: EVENT_TIME_ZONE });
const control = (text, onclick) => el('button', { className: 'button secondary', type: 'button', text, onclick });
const notice = () => el('p', { className: 'muted', attrs: { role: 'status' } });
const planLabels = { interested: 'Me interesa', going: 'Voy' };
const link = (id, text) => el('a', { href: routes.evento('evento-' + id), text });
const line = (...children) => el('div', { className: 'hub-actions' }, children);

export function eventParticipation(item) {
  const area = el('section', { className: 'profile-block', attrs: { 'aria-label': 'Tu plan' } });
  const message = notice();
  const actions = line();
  const share = control('Compartir evento', async () => {
    const url = new URL(routes.evento(item.slug), location.origin).href;
    try {
      if (navigator.share) await navigator.share({ title: item.title, url });
      else { await navigator.clipboard.writeText(url); message.textContent = 'Enlace copiado.'; }
    } catch (e) { if (e.name !== 'AbortError') message.textContent = url; }
  });
  area.append(line(share), actions, message);
  if (item.cancelled || new Date(item.startsAt) <= new Date()) {
    actions.append(el('strong', { text: item.cancelled ? 'Evento cancelado. No acudas a esta función.' : 'Este evento ya comenzó.' }));
    return area;
  }
  if (!item.changedAt || !item.id.startsWith('sbe-')) return area;
  const eventId = item.id.slice(4);
  async function load() {
    const user = (await getSession())?.user;
    if (!user) {
      actions.append(el('a', { className: 'button secondary', href: routes.cuenta, text: 'Inicia sesión para marcar «Me interesa» o «Voy»' }));
      return;
    }
    const [plan] = await myPlans(user.id, eventId);
    let current = plan?.response;
    function paint() {
      actions.replaceChildren(...Object.entries(planLabels).map(([value, label]) => {
        const btn = control(current === value ? '✓ ' + label : label, async () => {
          const next = current === value ? null : value;
          for (const b of actions.querySelectorAll('button')) b.disabled = true;
          try {
            await setPlan(user.id, eventId, current, next, item.changedAt);
            current = next;
            message.textContent = current ? 'Guardado en Mi cuenta · Mis planes. Solo tú lo ves; no es una reserva.' : 'Se quitó de tus planes.';
          } catch { message.textContent = 'No pudimos cambiar tu plan. Actualiza el evento y vuelve a intentar.'; }
          paint();
        });
        btn.setAttribute('aria-pressed', String(current === value));
        return btn;
      }), el('a', { href: routes.cuenta, text: 'Mis planes y avisos' }));
    }
    message.textContent = 'Tu elección es privada y no reserva un lugar.';
    paint();
  }
  load().catch(() => { message.textContent = 'No pudimos cargar tus planes.'; });
  return area;
}

export function plansSection(userId) {
  const body = el('div', { className: 'hub-list' });
  const section = el('section', { id: PLAN_NOTICES_ID, className: 'profile-block', attrs: { 'aria-labelledby': PLAN_NOTICES_ID + '-title' } }, [el('h2', { id: PLAN_NOTICES_ID + '-title', text: 'Mis planes y avisos' }), body]);
  const message = notice();
  section.append(message);
  async function paint() {
    const rows = await myPlans(userId);
    window.dispatchEvent(new CustomEvent(EVENT_NOTICES_CHANGED, { detail: { userId, count: noticeCount(rows) } }));
    const entries = rows.map(({ event_id: id, events: event, response, seen_change: seen }) => {
      const changed = hasEventNotice({ events: event, seen_change: seen });
      const text = !event ? 'Ya no está disponible' : event.cancelled ? 'Cancelado' : changed ? 'Cambió el evento' : planLabels[response];
      const details = el('div', { className: 'hub-text' }, [el('strong', { text }), event ? el('p', {}, [link(id, event.title), ' · ' + when(event.starts_at) + ' CDMX']) : null]);
      const save = (next) => async (e) => {
        const button = e.currentTarget;
        button.disabled = true;
        try { await setPlan(userId, id, response, next, event?.changed_at); await paint(); message.textContent = next ? 'Aviso leído.' : 'Se quitó de tus planes.'; }
        catch { button.disabled = false; message.textContent = 'No pudimos guardar los cambios.'; }
      };
      return el('article', { className: 'hub-card' }, [details, changed && !event.cancelled && Date.parse(event.starts_at) > Date.now() ? control('Marcar leído', save(response)) : null, control(event?.cancelled ? 'Quitar plan cancelado' : 'Quitar', save(null))]);
    });
    body.replaceChildren(...(entries.length ? entries : [el('p', { className: 'muted', text: 'Marca «Me interesa» o «Voy» en un evento para consultar aquí sus cambios y cancelaciones.' })]));
  }
  paint().then(() => { if (section.isConnected && location.hash === '#' + PLAN_NOTICES_ID) section.scrollIntoView(); }).catch((error) => { message.textContent = isMissingSocialSchema(error) ? 'Los avisos de eventos aún no están habilitados.' : 'No pudimos consultar tus planes.'; });
  return section;
}

// Solo el invitado confirma la colaboración. El organizador puede retirar la solicitud.
export function creditControls(row, refresh) {
  const panel = el('details', { className: 'pe-field' }, [el('summary', { text: 'Artistas y sede' })]);
  const message = notice();
  const credits = row.event_credits || [];
  const options = [...getArtists().map((a) => ({ ...a, kind: 'artista' })), ...getVenues().map((v) => ({ ...v, kind: 'foro' }))]
    .filter((p) => p.id.startsWith('sb-'));
  for (const credit of credits) {
    const target = options.find((p) => p.id === 'sb-' + (credit.artist_id || credit.venue_id));
    panel.append(line(el('span', { text: (target?.name || 'Perfil no visible') + (credit.accepted ? ' · Confirmado' : ' · Invitación pendiente') }), control('Retirar', async () => {
      if (!window.confirm('¿Retirar este crédito o invitación?')) return;
      try { await answerInvitation(credit.id, false); await refresh(); } catch { message.textContent = 'No pudimos retirar la invitación.'; }
    })));
  }
  const available = options.filter((p) => p.id !== 'sb-' + row.artist_id && !(p.kind === 'foro' && (row.venue_id || credits.some((c) => c.venue_id))) && !credits.some((c) => p.id === 'sb-' + (c.artist_id || c.venue_id)));
  if (available.length) {
    const select = el('select', { attrs: { 'aria-label': 'Perfil al que invitar' } }, available.map((p, i) => el('option', { value: String(i), text: p.name + ' · ' + p.kind })));
    panel.append(select, control('Invitar a participar', async (e) => {
      const target = available[Number(select.value)];
      const btn = e.currentTarget; btn.disabled = true;
      try { await inviteProfile(row.id, target.kind, target.id.slice(3)); announce('Invitación enviada en Cuicoyan.'); await refresh(); }
      catch { message.textContent = 'No pudimos invitar a este perfil.'; btn.disabled = false; }
    }));
  } else if (!credits.length) panel.append(el('p', { text: 'No hay más perfiles publicados disponibles para invitar.' }));
  panel.append(el('small', { text: 'El crédito aparece cuando el perfil acepta en Eventos. Esta invitación no le da permiso para editar.' }), message);
  return panel;
}

export function incomingInvitations(profile) {
  const section = el('section', { attrs: { 'aria-live': 'polite' } });
  const message = notice();
  async function paint() {
    const invitations = (await listInvitations(profile.kind, profile.id)).filter((i) => i.events && !i.events.cancelled && Date.parse(i.events.starts_at) > Date.now());
    if (!invitations.length) { section.replaceChildren(); return; }
    section.replaceChildren(el('h3', { text: 'Invitaciones y colaboraciones' }), ...invitations.map((i) => {
      const answer = (accepted) => async () => {
        if (!accepted && !window.confirm('¿Retirar tu participación o rechazar esta invitación?')) return;
        try { await answerInvitation(i.id, accepted); await paint(); announce(accepted ? 'Participación confirmada.' : 'Participación retirada.'); }
        catch { message.textContent = 'No pudimos actualizar la invitación.'; }
      };
      return line(link(i.event_id, i.events.title), when(i.events.starts_at), i.accepted ? 'Confirmada' : control('Aceptar crédito', answer(true)), control(i.accepted ? 'Retirarme' : 'Rechazar', answer(false)));
    }), message);
  }
  paint().catch(() => { section.textContent = 'Invitaciones no disponibles por ahora.'; });
  return section;
}
