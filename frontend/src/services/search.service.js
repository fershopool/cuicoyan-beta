import { matchesCityDate, isFreeEvent } from '../utils/cdmx-calendar.js';
import { matchesQuery, profileEventsText } from './search-logic.js';

export function searchItems(items, { q = '', categoria = '', intencion = '' } = {}, events = [], now = new Date()) {
  return items.filter((item) => {
    const isProfile = !item.title;
    const haystack = [item.title, item.name, item.description, item.discipline, item.tagline, item.zone, item.venueName, item.venueZone, item.venueRoom, ...(item.aliases || []), ...(item.venueAliases || []), ...(item.categorySlugs || []), isProfile ? profileEventsText(item, events) : ''].join(' ');
    const categoryOk = !categoria || (item.categorySlugs || []).includes(categoria) || (isProfile && profileEventsText(item, events).includes(categoria));
    const intentionOk = !intencion
      || (intencion === 'fin-de-semana' ? !isProfile && matchesCityDate(item.startsAt, 'weekend', now)
        : intencion === 'libre' ? !isProfile && isFreeEvent(item) : (item.intentions || []).includes(intencion));
    return categoryOk && intentionOk && matchesQuery(haystack, q);
  });
}
