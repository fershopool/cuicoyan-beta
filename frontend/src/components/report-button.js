// Botón «Reportar» para perfiles, eventos e historias publicados por la comunidad.
// Con sesión envía el reporte a Supabase; sin sesión ofrece iniciar sesión o escribir al correo de contacto.
import { el, announce } from '../utils/dom.js';
import { CONTACT_EMAIL } from '../config/contact.js';
import { isConfigured, getSession, signInWithGoogle } from '../services/supabase.service.js';
import { sendReport } from '../services/moderation.service.js';
import { REPORT_REASONS, REPORT_DETAILS_MAX, reportTarget } from '../services/moderation-logic.js';

let seq = 0;

function dialogWith(label, children) {
  const dialog = el('dialog', { className: 'story-dialog report-dialog', attrs: { 'aria-label': label } }, [
    el('button', { type: 'button', className: 'story-close', text: '×', attrs: { 'aria-label': 'Cerrar' }, onclick: () => dialog.close() }), ...children,
  ]);
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

const mailLink = () => el('a', { href: `mailto:${CONTACT_EMAIL}`, text: CONTACT_EMAIL });

export async function openReport(target, name) {
  const title = el('h2', { text: 'Reportar contenido' });
  const session = isConfigured() ? await getSession().catch(() => null) : null;
  if (!session) {
    dialogWith('Reportar contenido', [title,
      el('p', { text: 'Para evitar abusos, los reportes se envían con una cuenta.' }),
      isConfigured() ? el('button', { type: 'button', className: 'button', text: 'Iniciar sesión con Google', onclick: () => signInWithGoogle(window.location.href).catch(() => announce('No pudimos iniciar tu sesión.')) }) : null,
      el('p', { className: 'muted' }, ['Si no tienes cuenta, escríbenos a ', mailLink(), ' con el enlace de esta página.'])]);
    return;
  }
  const id = ++seq;
  const reason = el('select', { id: `report-reason-${id}`, required: true }, [el('option', { value: '', text: 'Elige un motivo' }), ...REPORT_REASONS.map(([value, text]) => el('option', { value, text }))]);
  const details = el('textarea', { id: `report-details-${id}`, maxLength: REPORT_DETAILS_MAX, rows: 3 });
  const message = el('p', { className: 'form-error', attrs: { role: 'alert' } });
  const submit = el('button', { type: 'submit', className: 'button', text: 'Enviar reporte' });
  const field = (label, control) => el('div', { className: 'pe-field' }, [el('label', { htmlFor: control.id, text: label }), control]);
  const form = el('form', { className: 'pe-form' }, [field('Motivo', reason), field('Qué pasa (opcional)', details), message, submit]);
  const dialog = dialogWith('Reportar contenido', [title, el('p', { className: 'muted', text: `Estás reportando «${name}». Solo el equipo de Cuicoyan ve tu reporte.` }), form]);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    submit.disabled = true; message.textContent = '';
    try {
      await sendReport({ ...target, reason: reason.value, details: details.value });
      form.replaceWith(el('p', { attrs: { role: 'status' }, text: 'Gracias. El equipo lo revisará y, si incumple las reglas, lo bajará.' }));
      announce('Reporte enviado');
    } catch (error) {
      message.textContent = /máximo 10/.test(error?.message || '') ? 'Llegaste al máximo de 10 reportes al día.' : (error?.message && !error.code ? error.message : 'No pudimos enviar el reporte. Inténtalo de nuevo.');
      submit.disabled = false;
    }
  });
  void dialog;
}

// `type`: 'artista' | 'foro' | 'evento'. Devuelve null para contenido editorial o de demostración.
export function reportButton(type, item) {
  const target = reportTarget(type, item);
  if (!target) return null;
  const name = item.name || item.title || 'este contenido';
  return el('button', { type: 'button', className: 'button ghost report-button', text: 'Reportar', onclick: () => openReport(target, name) });
}
