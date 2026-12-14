// The public build is an agenda unless an isolated test explicitly enables the pilot.
export { agendaOnly } from './site-edition.js';
const pilotRoutes = new Set(['comunidad', 'creadores', 'unete', 'invitacion', 'admin', 'cuenta', 'perfil']);
export function isPilotRoute(route) { return pilotRoutes.has(route); }
export const openMode = (requested) => requested === 'pilot' ? 'pilot' : 'agenda';
