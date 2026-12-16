/* WhatsApp message templates and links. Pure functions: money is in paise. */
(function (root) {
'use strict';
const report = typeof module === 'object' && module.exports ? require('./report.js') : root.PriceLog;
const { entries, timeOf, addDays, weekStart, dayOf, details } = report;

const rupees = p => '₹' + (Math.abs(p) / 100).toLocaleString('en-IN', { minimumFractionDigits: p % 100 ? 2 : 0, maximumFractionDigits: 2 });
const signed = p => (p > 0 ? '+' : p < 0 ? '−' : '') + rupees(p);
const format = (day, options) => new Date(day + 'T00:00:00Z').toLocaleDateString('en-IN', { timeZone: 'UTC', ...options });
const dayName = day => format(day, { weekday: 'short', day: 'numeric', month: 'short' });
const clock12 = h => { const [hour, minute] = h.split(':').map(Number); return (hour % 12 || 12) + ':' + String(minute).padStart(2, '0') + (hour < 12 ? ' am' : ' pm'); };

/* How a collected amount arrived: '' for any other entry. */
const paidLabel = x => x.u && x.c ? 'UPI ' + rupees(x.u) + ' + Cash ' + rupees(x.c) : x.u ? 'UPI' : x.c ? 'Cash' : '';
const detail = x => { const t = [paidLabel(x), x.n].filter(Boolean).join(', '); return t ? ' (' + t + ')' : ''; };

/* period is 'day' or 'week'; day is any date inside it. */
function buildMessage(person, period, day) {
  const from = period === 'week' ? weekStart(day) : day;
  const to = period === 'week' ? addDays(from, 6) : day;
  const all = entries(person).filter(x => dayOf(x) <= to);
  const inside = all.filter(x => dayOf(x) >= from);
  const sum = list => list.reduce((s, x) => s + x.a, 0);
  const total = sum(all);
  const title = period === 'week'
    ? 'Weekly log, ' + format(from, { day: 'numeric', month: 'short' }) + ' to ' + format(to, { day: 'numeric', month: 'short', year: 'numeric' })
    : 'Daily log, ' + format(day, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const lines = inside.map(x =>
    (period === 'week' || x.d !== day ? dayName(x.d) + ', ' : '') + clock12(timeOf(x)) + ': ' + signed(x.a) + detail(x));
  return [
    'Hello ' + person.name + ',',
    '*' + title + '*',
    '',
    ...(lines.length ? lines : ['No entries in this period.']),
    '',
    'Earlier balance: ' + signed(total - sum(inside)),
    'Plus: ' + rupees(sum(inside.filter(x => x.a > 0))),
    'Minus: ' + rupees(sum(inside.filter(x => x.a < 0))),
    '*Total: ' + signed(total) + '*',
  ].join('\n');
}

/* Everything between two dates, person by person. There is no combined total. */
function buildRangeMessage(people, from, to, only) {
  const date = day => format(day, { day: 'numeric', month: 'short', year: 'numeric' });
  const blocks = details(people, from, to, only).map(p => [
    p.name,
    ...p.items.map(x => format(x.d, { day: 'numeric', month: 'short' }) + ' ' + clock12(timeOf(x)) + ': ' +
      (x.o ? 'earlier balance ' : '') + signed(x.a) + detail(x)),
    'Earlier balance: ' + signed(p.earlier),
    'Plus: ' + rupees(p.plus),
    'Minus: ' + rupees(p.minus),
    'Total: ' + signed(p.total),
  ].join('\n'));
  return ['Log, ' + (from === to ? date(from) : date(from) + ' to ' + date(to)), ...(blocks.length ? blocks : ['No entries in these dates.'])].join('\n\n');
}

/* ₹ and the long minus force costly 70 character texts, so SMS uses plain ones. */
const plainText = text => text.replace(/₹/g, 'Rs ').replace(/−/g, '-');
/* How many SMS a text needs. Any non-Latin letter shortens each part. */
function smsParts(text) {
  const plain = /^[\x20-\x7e\n]*$/.test(text);
  const [one, many] = plain ? [160, 153] : [70, 67];
  return text.length <= one ? 1 : Math.ceil(text.length / many);
}
/* iPhone separates the body with &, Android with ?. */
const smsLink = (digits, text, ios) => 'sms:' + (digits ? '+' + digits : '') + (ios ? '&' : '?') + 'body=' + encodeURIComponent(text);

/* Returns digits with country code, '' for no number, or null if it cannot be a phone number. */
function phoneDigits(input) {
  const text = String(input || '').trim();
  if (!text) return '';
  if (!/^\+?[\d\s().-]+$/.test(text)) return null;
  let digits = text.replace(/\D/g, '');
  if (!text.startsWith('+')) {
    if (digits.length === 11 && digits[0] === '0') digits = digits.slice(1);
    if (digits.length === 10) digits = '91' + digits;
    else if (!(digits.length === 12 && digits.startsWith('91'))) return null;
  }
  return digits.length >= 8 && digits.length <= 15 ? digits : null;
}

/* Without a number WhatsApp asks who to send to. */
const whatsappLink = (digits, text) => 'https://wa.me/' + (digits || '') + '?text=' + encodeURIComponent(text);

const api = { paidLabel, buildRangeMessage, plainText, smsParts, smsLink, buildMessage, phoneDigits, whatsappLink };
if (typeof module === 'object' && module.exports) module.exports = api;
else root.PriceLog = Object.assign(root.PriceLog || {}, api);
})(typeof window === 'undefined' ? this : window);
