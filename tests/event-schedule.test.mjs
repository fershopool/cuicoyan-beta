import test from 'node:test';
import assert from 'node:assert/strict';
import { calendarMonthDays, eventsByCityDay, isCalendarMonth, shiftCalendarMonth } from '../frontend/src/utils/event-schedule.js';

test('calendar starts on Monday and correctly lays out a leap February', () => {
  const cells = calendarMonthDays('2028-02');
  assert.equal(cells.length % 7, 0);
  assert.equal(cells[0], '');
  assert.equal(cells[1], '2028-02-01');
  assert.equal(cells.filter(Boolean).length, 29);
  assert.equal(cells.filter(Boolean).at(-1), '2028-02-29');
  assert.equal(calendarMonthDays('2027-02').filter(Boolean).length, 28);
  assert.deepEqual(calendarMonthDays('2027-13'), []);
});

test('month controls handle year boundaries and ignore invalid query values', () => {
  assert.equal(shiftCalendarMonth('2026-12', 1), '2027-01');
  assert.equal(shiftCalendarMonth('2026-01', -1), '2025-12');
  assert.equal(isCalendarMonth('2026-1'), false);
  assert.equal(isCalendarMonth('/unete/'), false);
  assert.equal(shiftCalendarMonth('2199-12', 1), '');
});

test('calendar groups occurrences by the CDMX date, not UTC or the device timezone', () => {
  const events = [
    { id: 'newMonthUtc', startsAt: '2027-01-01T01:00:00Z' },
    { id: 'late', startsAt: '2026-12-15T02:00:00Z' },
    { id: 'early', startsAt: '2026-12-14T17:30:00Z' },
    { id: 'otherMonth', startsAt: '2027-01-01T08:00:00Z' },
    { id: 'invalid', startsAt: 'not a date' },
  ];
  const grouped = eventsByCityDay(events, '2026-12');
  assert.deepEqual([...grouped.keys()], ['2026-12-14', '2026-12-31']);
  assert.deepEqual(grouped.get('2026-12-14').map(e => e.id), ['early','late']);
  assert.deepEqual(grouped.get('2026-12-31').map(e => e.id), ['newMonthUtc']);
});
