/* Daily and weekly sums. Pure functions: dates are 'YYYY-MM-DD' strings, money is in paise. */
(function (root) {
'use strict';

const pad = n => String(n).padStart(2, '0');
const localDate = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const clock = d => pad(d.getHours()) + ':' + pad(d.getMinutes());
/* Entries saved before times existed fall back to when they were created. */
const timeOf = x => x.h || (x.t ? clock(new Date(x.t)) : '00:00');
const addDays = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);

/* The book runs on India time, and a new day starts at 6 am. */
const IST = 5.5 * 36e5, DAY_STARTS = '06:00';
const istDate = (ms = Date.now()) => new Date(ms + IST).toISOString().slice(0, 10);
const istTime = (ms = Date.now()) => new Date(ms + IST).toISOString().slice(11, 16);
const businessDay = (ms = Date.now()) => new Date(ms + IST - 6 * 36e5).toISOString().slice(0, 10);
/* The day an entry counts towards. '' is an earlier balance: it is before every day. */
const dayOf = x => x.o ? '' : timeOf(x) < DAY_STARTS ? addDays(String(x.d), -1) : String(x.d);
const weekStart = day => addDays(day, -((new Date(day + 'T00:00:00Z').getUTCDay() + 6) % 7));

/* Oldest first. */
const entries = person => Object.entries(person.e || {})
  .filter(([, v]) => v && Number.isFinite(v.a))
  .map(([id, v]) => ({ id, ...v }))
  .sort((a, b) => !!b.o - !!a.o || String(a.d).localeCompare(String(b.d)) || timeOf(a).localeCompare(timeOf(b)) || a.t - b.t);

/*
 * One row per person for the period from..to (inclusive).
 * plus and minus cover the period; total is the balance at the end of it.
 */
function tally(people, from, to, keepAll) {
  const rows = [];
  for (const p of people) {
    const row = { id: p.id, name: String(p.name), plus: 0, minus: 0, total: 0, count: 0 };
    for (const x of entries(p)) {
      const day = dayOf(x);
      if (day > to) continue;
      row.total += x.a;
      if (!day || day < from) continue;
      row.count++;
      if (x.a > 0) row.plus += x.a; else row.minus += x.a;
    }
    if (keepAll || row.count || row.total) rows.push(row);
  }
  rows.sort((a, b) => a.name.localeCompare(b.name));
  const sum = key => rows.reduce((s, r) => s + r[key], 0);
  return { rows, plus: sum('plus'), minus: sum('minus'), total: sum('total'), count: sum('count') };
}

/* The letter a name is filed under, as in a phone's contacts. '#' is for numbers and symbols. */
function initial(name) {
  const first = Array.from(String(name).trim().normalize('NFD'))[0] || '';
  return /\p{L}/u.test(first) ? first.toUpperCase() : '#';
}
/* [{letter, rows}] in alphabetical order, with '#' last. */
function byLetter(rows) {
  const groups = new Map();
  for (const row of [...rows].sort((a, b) => a.name.trim().localeCompare(b.name.trim(), 'en', { sensitivity: 'base', numeric: true }))) {
    const letter = initial(row.name);
    if (!groups.has(letter)) groups.set(letter, []);
    groups.get(letter).push(row);
  }
  return [...groups].map(([letter, list]) => ({ letter, rows: list }))
    .sort((a, b) => (a.letter === '#') - (b.letter === '#') || a.letter.localeCompare(b.letter));
}

/* Calendar months are 'YYYY-MM'. */
const addMonths = (month, n) => { const [y, m] = month.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7); };
/* The cells of a month, Monday first: null for the blanks before the 1st. */
function monthDays(month) {
  const first = month + '-01';
  const blanks = (new Date(first + 'T00:00:00Z').getUTCDay() + 6) % 7;
  const cells = Array(blanks).fill(null);
  for (let day = first; day.startsWith(month); day = addDays(day, 1)) cells.push(day);
  return cells;
}
/*
 * The date someone promised to pay: person.due = { d: 'YYYY-MM-DD', t: when it was entered }.
 * It stops counting once they owe nothing, or cleared their balance at any time after promising.
 */
function dueDate(person) {
  const promise = person.due;
  if (!promise || !promise.d) return '';
  let balance = 0;
  for (const x of entries(person).sort((a, b) => a.t - b.t)) {
    balance += x.a;
    if (x.t >= promise.t && balance >= 0) return '';
  }
  return balance < 0 ? String(promise.d) : '';
}
const daysBetween = (from, to) => Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 864e5);
/* A Google Calendar event at 10:00 India time on that day, so the phone itself can remind. */
function calendarLink(title, day) {
  const d = day.replace(/-/g, '');
  return 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(title) + '&dates=' + d + 'T043000Z/' + d + 'T050000Z';
}

/* The day an entry appears on in the calendar. An earlier balance shows on the date it was added. */
const shownOn = x => x.o ? String(x.d) : dayOf(x);

/*
 * Everything in from..to, person by person. earlier is the balance brought into
 * the range (earlier balances included). Each listed item carries the running total.
 */
function details(people, from, to, only) {
  const out = [];
  for (const p of people) {
    if (only && p.id !== only) continue;
    const counted = entries(p).filter(x => dayOf(x) <= to);
    const inside = counted.filter(x => !x.o && dayOf(x) >= from);
    const sum = list => list.reduce((s, x) => s + x.a, 0);
    const total = sum(counted), plus = sum(inside.filter(x => x.a > 0)), minus = sum(inside.filter(x => x.a < 0));
    const earlier = total - plus - minus;
    let running = earlier;
    const added = entries(p).filter(x => x.o && x.d >= from && x.d <= to).map(x => ({ ...x, total: earlier }));
    const items = [...added, ...inside.map(x => ({ ...x, total: (running += x.a) }))];
    if (items.length || only) out.push({ id: p.id, name: String(p.name), ph: p.ph, items, earlier, plus, minus, total });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

const api = { dueDate, daysBetween, calendarLink, addMonths, monthDays, shownOn, details, localDate, clock, timeOf, addDays, weekStart, entries, tally, initial, byLetter, istDate, istTime, businessDay, dayOf };
if (typeof module === 'object' && module.exports) module.exports = api;
else root.PriceLog = Object.assign(root.PriceLog || {}, api);
})(typeof window === 'undefined' ? this : window);
