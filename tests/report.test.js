const test = require('node:test');
const assert = require('node:assert');
const { tally, weekStart, addDays, entries, byLetter, businessDay, dayOf, details, monthDays, addMonths } = require('../js/report.js');

const people = [
  { id: 'a', name: 'Ravi', e: { 1: { a: 50000, d: '2026-12-06', h: '12:00', t: 1 }, 2: { a: -20000, d: '2026-12-07', h: '09:00', t: 2 }, 3: { a: 10000, d: '2026-12-13', h: '18:30', t: 3 } } },
  { id: 'b', name: 'Anil', e: { 4: { a: -700, d: '2026-12-14', h: '12:00', t: 4 }, 5: null } },
];

test('weeks start on Monday', () => {
  assert.strictEqual(weekStart('2026-12-14'), '2026-12-14');
  assert.strictEqual(weekStart('2026-12-13'), '2026-12-07');
  assert.strictEqual(addDays('2026-12-31', 1), '2027-01-01');
});

test('a week counts its own entries and carries the older balance into the total', () => {
  const r = tally(people, '2026-12-07', '2026-12-13');
  assert.deepStrictEqual([r.rows.length, r.plus, r.minus, r.total], [1, 10000, -20000, 40000]);
});

test('entries are ordered by date then time', () => {
  const p = { e: { x: { a: 1, d: '2026-12-01', h: '18:00', t: 1 }, y: { a: 2, d: '2026-12-01', h: '08:00', t: 2 } } };
  assert.deepStrictEqual(entries(p).map(e => e.id), ['y', 'x']);
});

test('names are filed by letter like contacts, with numbers last', () => {
  const groups = byLetter(['suresh', '7 Hills Traders', 'Anil', 'Éshwar', 'Arun', 'ರವಿ'].map(name => ({ name })));
  assert.deepStrictEqual(groups.map(g => g.letter), ['A', 'E', 'S', 'ರ', '#']);
  assert.deepStrictEqual(groups[0].rows.map(r => r.name), ['Anil', 'Arun']);
});

test('the day changes at 6 am India time', () => {
  assert.strictEqual(businessDay(Date.parse('2026-12-14T05:59:00+05:30')), '2026-12-13');
  assert.strictEqual(businessDay(Date.parse('2026-12-14T06:00:00+05:30')), '2026-12-14');
  assert.strictEqual(dayOf({ d: '2026-12-14', h: '02:00' }), '2026-12-13');
});

test('an earlier balance counts in the total, never in a day', () => {
  const p = [{ id: 'a', name: 'A', e: { 1: { a: 500000, d: '2026-12-14', h: '09:00', o: true, t: 1 }, 2: { a: -100, d: '2026-12-14', h: '10:00', t: 2 } } }];
  const r = tally(p, '2026-12-14', '2026-12-14');
  assert.deepStrictEqual([r.plus, r.minus, r.total], [0, -100, 499900]);
});

test('a date range lists its entries with a running total', () => {
  const [r] = details(people, '2026-12-07', '2026-12-13');
  assert.deepStrictEqual([r.earlier, r.plus, r.minus, r.total], [50000, 10000, -20000, 40000]);
  assert.deepStrictEqual(r.items.map(x => x.total), [30000, 40000]);
});

test('month grids start on Monday', () => {
  const cells = monthDays('2026-12');
  assert.deepStrictEqual([cells.indexOf('2026-12-01'), cells.length], [1, 32]);
  assert.strictEqual(addMonths('2026-12', 1), '2027-01');
});

const { dueDate, daysBetween, calendarLink } = require('../js/report.js');
test('a pay date lasts until the money is cleared', () => {
  const owe = { a: -50000, d: '2026-12-10', t: 1 }, part = { a: 20000, d: '2026-12-14', t: 3 };
  const person = e => ({ due: { d: '2026-12-20', t: 2 }, e });
  assert.strictEqual(dueDate(person({ 1: owe })), '2026-12-20');
  assert.strictEqual(dueDate(person({ 1: owe, 2: part })), '2026-12-20', 'part payment keeps the date');
  const paid = { 1: owe, 2: { a: 50000, d: '2026-12-14', t: 3 } };
  assert.strictEqual(dueDate(person(paid)), '');
  assert.strictEqual(dueDate(person({ ...paid, 3: { a: -100, d: '2026-12-22', t: 4 } })), '', 'a later debt does not revive an old date');
  assert.strictEqual(dueDate({ e: { 1: owe } }), '');
});
test('days until a pay date, and its calendar event at 10:00 India time', () => {
  assert.deepStrictEqual([daysBetween('2026-12-13', '2026-12-16'), daysBetween('2026-12-13', '2026-12-11'), daysBetween('2026-12-31', '2027-01-01')], [3, -2, 1]);
  assert.strictEqual(calendarLink('Collect ₹500 from Ravi', '2026-12-18'), 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=Collect%20%E2%82%B9500%20from%20Ravi&dates=20261218T043000Z/20261218T050000Z');
});
