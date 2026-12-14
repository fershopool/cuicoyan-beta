// Filas de public.events -> evento con la misma forma que usan las páginas. Probada en tests.
import { cleanText, safeMediaPath } from './published-logic.js';

export function eventFromRow(row, { artists = [], venues = [], mediaUrl = () => '', dateLabel }) {
  const artist = row?.artist_id ? artists.find((item) => item.id === `sb-${row.artist_id}`) : null;
  const credits = Array.isArray(row?.event_credits) ? row.event_credits.filter((c) => c.accepted === true) : [];
  const venueId = row?.venue_id || credits.find((c) => c.venue_id)?.venue_id;
  const venue = venueId ? venues.find((item) => item.id === `sb-${venueId}`) : null;
  const title = cleanText(row?.title, 160);
  if (!(row?.artist_id ? artist : row?.venue_id && venue) || !title || Number.isNaN(Date.parse(row.starts_at))) return null;
  const category = cleanText(row.category, 40);
  const path = safeMediaPath(row.image_path);
  return {
    id: `sbe-${row.id}`,
    slug: `evento-${row.id}`,
    title,
    description: cleanText(row.description, 2000) || 'Evento publicado en Cuicoyan.',
    startsAt: row.starts_at,
    dateLabel: dateLabel(row.starts_at),
    venueId: venue?.id || '',
    venueName: venue?.name || cleanText(row.place, 160) || 'Sede por confirmar',
    venueZone: venue?.zone || 'CDMX',
    venueAddress: venue?.address || '',
    artistIds: [...new Set([artist?.id, ...credits.map((c) => artists.find((a) => a.id === `sb-${c.artist_id}`)?.id)].filter(Boolean))],
    cancelled: row.cancelled === true,
    changedAt: row.changed_at || '',
    categorySlugs: category ? [category] : [],
    intentions: [],
    audience: 'Todo público',
    priceLabel: cleanText(row.price, 60) || 'Por confirmar',
    imageTone: 'turquoise',
    imageUrl: path ? mediaUrl(path) : '',
    contentStatus: 'published',
    isDemo: false,
    source: 'comunidad',
  };
}
