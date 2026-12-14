import { cityDay } from './cdmx-calendar.js';

const monthPattern = /^(?:19|20|21)\d{2}-(?:0[1-9]|1[0-2])$/;
export const isCalendarMonth = (month) => typeof month === 'string' && monthPattern.test(month);
const asDate = (day) => new Date(day + 'T12:00:00Z');
const iso = (date) => date.toISOString().slice(0, 10);
const monthName = new Intl.DateTimeFormat('es-MX', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dayName = new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
export const todayInMexico = () => cityDay();
export const formatCalendarMonth = (month) => monthName.format(asDate(month + '-01'));
export const formatCalendarDay = (day) => dayName.format(asDate(day));

export function shiftCalendarMonth(month, amount) {
  if (!isCalendarMonth(month) || !Number.isInteger(amount)) return '';
  const date = asDate(month + '-01');
  date.setUTCMonth(date.getUTCMonth() + amount);
  if (!Number.isFinite(date.getTime())) return '';
  const shifted = iso(date).slice(0, 7);
  return isCalendarMonth(shifted) ? shifted : '';
}

export function calendarMonthDays(month) {
  if (!isCalendarMonth(month)) return [];
  const date = asDate(month + '-01');
  const offset = (date.getUTCDay() + 6) % 7;
  const cells = Array(offset).fill('');
  while (iso(date).startsWith(month + '-')) {
    cells.push(iso(date));
    date.setUTCDate(date.getUTCDate() + 1);
  }
  while (cells.length % 7) cells.push('');
  return cells;
}

export function eventsByCityDay(items, month) {
  const days = new Map();
  if (!isCalendarMonth(month)) return days;
  for (const event of items) {
    const day = cityDay(event.startsAt);
    if (!day.startsWith(month + '-')) continue;
    if (!days.has(day)) days.set(day, []);
    days.get(day).push(event);
  }
  for (const events of days.values()) events.sort((a,b) => new Date(a.startsAt) - new Date(b.startsAt));
  return new Map([...days.entries()].sort(([a],[b]) => a.localeCompare(b)));
}
