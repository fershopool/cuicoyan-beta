import { matchesQuery, profileEventsText } from './search-logic.js';

export function searchItems(items, { q = '', categoria = '', intencion = '' } = {}, events = []) {
  return items.filter((item) => {
    const isProfile = !item.title;
    const haystack = [item.title, item.name, item.description, item.discipline, item.tagline, item.zone, ...(item.categorySlugs || []), isProfile ? profileEventsText(item, events) : ''].join(' ');
    const categoryOk = !categoria || (item.categorySlugs || []).includes(categoria) || (isProfile && profileEventsText(item, events).includes(categoria));
    const intentionOk = !intencion || (item.intentions || []).includes(intencion);
    return categoryOk && intentionOk && matchesQuery(haystack, q);
  });
}
