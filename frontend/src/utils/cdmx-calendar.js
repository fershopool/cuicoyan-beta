// Dates in the agenda belong to the event city, not to the visitor's device.
export const EVENT_TIME_ZONE = 'America/Mexico_City';

const formatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: EVENT_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

function cityParts(value) {
  if (value == null || value === '') return null;
  const instant = new Date(value);
  if (!Number.isFinite(instant.getTime())) return null;
  const parts = Object.fromEntries(formatter.formatToParts(instant).map(({ type, value }) => [type, value]));
  return { day: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

export const cityDay = (value = new Date()) => cityParts(value)?.day || '';
const civilDate = (day) => new Date(`${day}T00:00:00Z`);
const dateKey = (date) => date.toISOString().slice(0, 10);

export function shiftCityDay(day, amount) {
  const date = civilDate(day);
  date.setUTCDate(date.getUTCDate() + amount);
  return dateKey(date);
}

export function daysUntilSaturday(day) {
  return (6 - civilDate(day).getUTCDay() + 7) % 7;
}

export function matchesCityDate(startsAt, filter, now = new Date()) {
  if (!filter || filter === 'all') return true;
  const today = cityDay(now);
  const eventDay = cityDay(startsAt);
  if (!today || !eventDay) return false;
  if (filter === 'today') return eventDay === today;
  if (filter === 'month') return eventDay.slice(0, 7) === today.slice(0, 7);
  if (filter === 'weekend') {
    const saturday = shiftCityDay(today, civilDate(today).getUTCDay() === 0 ? -1 : daysUntilSaturday(today));
    return eventDay >= saturday && eventDay < shiftCityDay(saturday, 2);
  }
  return true;
}

export function cityDateTimeToInstant(day, time) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const target = Date.parse(`${day}T${time}:00Z`);
  if (!Number.isFinite(target)) return null;
  // Resolve the IANA zone offset, then validate the exact civil time round trip.
  let instant = target;
  for (let i = 0; i < 3; i += 1) {
    const local = cityParts(instant);
    if (local.day === day && local.time === time) return new Date(instant);
    const observed = Date.parse(`${local.day}T${local.time}:00Z`);
    instant += target - observed;
  }
  return null;
}

export function isFreeEvent(event) {
  const label = String(event?.priceLabel || '').trim().toLowerCase();
  return /^(?:gratis|entrada libre|gratuito|gratuita|sin costo|\$\s*0(?:[.,]00)?(?:\s*mxn)?)$/.test(label);
}
