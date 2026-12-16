/* Screens and interactions. */
(function () {
'use strict';
const { parse, parseCollection, paidLabel, openStore, openVoice, newId, timeOf, addDays, weekStart, entries, tally, istDate, istTime, businessDay, dayOf, byLetter, buildMessage, phoneDigits, whatsappLink,
  dueDate, daysBetween, calendarLink, addMonths, monthDays, shownOn, details, buildRangeMessage, plainText, smsParts, smsLink } = window.PriceLog;
const $ = id => document.getElementById(id);
const root = document.documentElement;
const SEEN = 'pricelog.briefed';

let store = null, voice = null, people = [], status = '';
let current = null, view = 'ledger', period = 'day', anchor = businessDay(), shownDay = anchor, older = false;
let allDues = false, collect = null, dueFor = '';
let sheet = null, sign = 0, listening = 0, briefed = '';
let share = null;
let picked = { from: businessDay(), to: businessDay(), month: businessDay().slice(0, 7), who: '', picking: false };

/* ---------- formatting ---------- */
const figure = p => (Math.abs(p) / 100).toLocaleString('en-IN', { minimumFractionDigits: p % 100 ? 2 : 0, maximumFractionDigits: 2 });
const money = p => '₹' + figure(p);
const signed = (p, unit = money) => (p > 0 ? '+' : p < 0 ? '−' : '') + unit(p);
const tone = p => p > 0 ? 'plus' : p < 0 ? 'minus' : '';
const today = () => businessDay();
const asDate = day => new Date(day + 'T00:00:00');
const format = (day, options) => { const d = asDate(day); return isNaN(d) ? String(day) : d.toLocaleDateString('en-IN', options); };
const shortDate = day => format(day, day.slice(0, 4) === today().slice(0, 4) ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: '2-digit' });
const longDate = day => format(day, { weekday: 'short', day: 'numeric', month: 'short' });
const niceTime = h => new Date('2000-01-01T' + h).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });
const tidy = s => s.trim().replace(/\s+/g, ' ');
const findPerson = name => people.find(p => String(p.name).toLowerCase() === tidy(name).toLowerCase());
const buzz = () => { if (navigator.vibrate) navigator.vibrate(12); };
function el(tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }

/* ---------- messages and saving ---------- */
function toast(text, undo) {
  $('toastText').textContent = text;
  $('undo').hidden = !undo;
  $('undo').onclick = () => { $('toast').hidden = true; save(undo(), 'Undone'); };
  $('toast').hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { $('toast').hidden = true; }, 6000);
}
function save(promise, message, undo) {
  if (message) toast(message, undo);
  promise.catch(e => toast('Not saved. Check your connection and try again. (' + ((e && (e.code || e.name)) || 'error') + ')'));
}

/* ---------- column tables ---------- */
/* Each row: { first, sub, plus, minus, total, onTap, letter }. letter marks where the A to Z strip jumps to. */
function table(heading, rows) {
  const nodes = [];
  const line = (tag, cls, first, sub, plus, minus, total) => {
    const n = el(tag, 'tr ' + cls), a = el('span', 'first', first);
    if (sub) a.append(el('small', '', sub));
    n.append(a, el('span', 'plus', plus ? figure(plus) : '–'), el('span', 'minus', minus ? figure(minus) : '–'), el('span', 'sum ' + tone(total), signed(total, figure)));
    return n;
  };
  const head = el('div', 'tr th');
  head.append(...[heading, 'Plus ₹', 'Minus ₹', 'Total ₹'].map(t => el('span', '', t)));
  nodes.push(head);
  for (const r of rows) {
    const n = line(r.onTap ? 'button' : 'div', '', r.first, r.sub, r.plus, r.minus, r.total);
    if (r.onTap) { n.type = 'button'; n.onclick = r.onTap; }
    if (r.letter) n.dataset.letter = r.letter;
    nodes.push(n);
  }
  return nodes;
}
const personRows = (result, tappable) => result.rows.map(r => ({ first: r.name, plus: r.plus, minus: r.minus, total: r.total, onTap: tappable ? () => go(r.id) : null }));

/* ---------- money owed to us ---------- */
/* A minus total means the person owes us. Each is named on their own line; amounts are never added together. */
const SOON = 3; /* days before a pay date that the app starts saying so */
function owing(list) {
  const day = today();
  return list.map(p => {
    const due = dueDate(p), days = due ? daysBetween(day, due) : null;
    return { id: p.id, name: String(p.name), total: balanceOf(p), due, days, soon: !!due && days <= SOON };
  }).filter(r => r.total < 0)
    /* Pay dates that are near or missed come first, then the biggest amounts. */
    .sort((a, b) => b.soon - a.soon || (a.soon ? a.days - b.days : a.total - b.total));
}
function dueLabel(r) {
  if (!r.due) return '';
  if (r.days < 0) return 'Overdue by ' + -r.days + (r.days === -1 ? ' day' : ' days');
  if (r.days === 0) return 'Collect today';
  if (r.days === 1) return 'Collect tomorrow';
  return r.days <= SOON ? 'Collect in ' + r.days + ' days' : 'Pays on ' + longDate(r.due);
}
function dueRow(r, onTap) {
  const row = el(onTap ? 'button' : 'div', 'due' + (r.soon ? ' soon' : '')), who = el('span', '', r.name + ' owes you');
  if (r.due) who.append(el('small', '', dueLabel(r)));
  row.append(who, el('b', '', money(-r.total)));
  if (onTap) { row.type = 'button'; row.onclick = onTap; }
  return row;
}
function button(cls, text, onClick) { const b = el('button', cls, text); b.type = 'button'; b.onclick = onClick; return b; }
function dues(screen) {
  const person = screen === 'person' ? people.find(p => p.id === current) : null;
  const searching = !$('search').hidden && $('search').value.trim();
  const list = !person && (screen !== 'ledger' || searching) ? [] : owing(person ? [person] : people);
  $('dues').hidden = !list.length;
  if (!list.length) return $('dues').replaceChildren();
  /* Everyone with a near date is shown, even past the first three. */
  const first = Math.max(3, list.filter(r => r.soon).length);
  const nodes = list.slice(0, person || allDues ? list.length : first).map(r => dueRow(r, person ? null : () => go(r.id)));
  if (person) {
    const acts = el('div', 'dueActs');
    acts.append(button('btn collect', 'Collect money', () => openCollect({})), button('btn', list[0].due ? 'Change pay date' : 'Set pay date', () => openDue(person.id)));
    nodes.push(acts);
  } else if (list.length > first) {
    nodes.push(button('due more', allDues ? 'Show fewer' : 'Show all ' + list.length + ' who owe you', () => { allDues = !allDues; render(); }));
  }
  $('dues').replaceChildren(...nodes);
}

/* ---------- pay dates ---------- */
function dueLink() {
  const person = people.find(p => p.id === dueFor), day = $('ddate').value;
  $('derr').textContent = day && day < today() ? 'Pick today or a later date.' : '';
  if (!person || !day || day < today()) return $('dcal').removeAttribute('href');
  $('dcal').href = calendarLink('Collect ' + money(-balanceOf(person)) + ' from ' + person.name, day);
}
function openDue(id) {
  const person = people.find(p => p.id === id);
  if (!person) return;
  dueFor = id;
  const set = dueDate(person);
  $('dwho').textContent = person.name + ' owes you ' + money(-balanceOf(person)) + '.';
  $('ddate').value = set;
  $('ddate').min = today();
  $('dclear').hidden = !set;
  dueLink();
  show('dueSheet');
}
/* Returns false, with the reason on screen, when the date cannot be used. */
function saveDue() {
  const person = people.find(p => p.id === dueFor), day = $('ddate').value;
  if (!person) return false;
  if (!day || day < today()) { $('derr').textContent = day ? 'Pick today or a later date.' : 'Choose a date.'; return false; }
  const before = person.due || null;
  if (dueDate(person) !== day) save(store.setDue(person.id, { d: day, t: Date.now() }), person.name + ' pays on ' + longDate(day), () => store.setDue(person.id, before));
  return true;
}

/* ---------- A to Z strip ---------- */
const ALPHABET = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
function index(letters) {
  const show = letters.length > 1;
  $('rail').hidden = !show;
  $('app').classList.toggle('has-rail', show);
  const extra = letters.filter(l => l !== '#' && !ALPHABET.includes(l));
  $('rail').replaceChildren(...[...ALPHABET, ...extra, '#'].map(l => el('span', letters.includes(l) ? '' : 'none', l)));
}
/* A letter with nobody under it goes to the next one that has someone. */
function jump(letter) {
  const firsts = [...$('table').querySelectorAll('[data-letter]')];
  if (!firsts.length) return;
  const order = [...$('rail').children].map(n => n.textContent);
  const at = order.indexOf(letter);
  const found = firsts.find(n => order.indexOf(n.dataset.letter) >= at) || firsts[firsts.length - 1];
  found.scrollIntoView({ block: 'start' });
}

/* ---------- rendering ---------- */
const range = () => period === 'day' ? [anchor, anchor] : [weekStart(anchor), addDays(weekStart(anchor), 6)];
/* The boxes above the list belong to one person. There is no combined total. */
function summary(plus, minus, total, notes) {
  for (const id in notes) $(id).textContent = notes[id];
  $('tp').textContent = money(plus);
  $('tm').textContent = money(minus);
  $('net').textContent = signed(total);
  $('net').className = tone(total);
}
function dockButton(id, icon, label, cls, currentTab) {
  const b = $(id);
  b.className = 'tab ' + cls;
  b.replaceChildren();
  if (icon.startsWith('M')) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    svg.setAttribute('viewBox', '0 0 24 24');
    path.setAttribute('d', icon);
    svg.append(path);
    b.append(svg);
  } else b.append(el('b', '', icon));
  b.append(el('span', '', label));
  if (currentTab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
}
function render() {
  if (!store) return;
  const person = people.find(p => p.id === current);
  if (current && !person) current = null;
  const reports = !person && view === 'reports';
  let nodes = [], empty = '', letters = [];

  const calendar = !person && view === 'calendar';
  $('calendar').hidden = !calendar;
  $('back').hidden = !person;
  $('addPerson').hidden = !!person;
  $('title').textContent = person ? person.name : reports ? 'Reports' : calendar ? 'Calendar' : 'Price log';
  $('status').textContent = status;
  const screen = person ? 'person' : reports ? 'reports' : calendar ? 'calendar' : 'ledger';
  $('app').dataset.screen = screen;
  for (const b of document.querySelectorAll('.nav[data-go]')) {
    if (b.dataset.go === screen) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  }
  $('banner').hidden = reports || calendar;
  $('deskPlus').hidden = $('deskMinus').hidden = !person;
  $('deskAdd').hidden = !!person;
  tick();
  $('reportControls').hidden = !reports;
  $('search').hidden = !people.length || (!wide.matches && screen !== 'ledger');
  $('summary').hidden = !person;
  $('personActs').hidden = !person;
  $('older').hidden = true;
  $('caption').textContent = '';
  $('delPerson').hidden = !person;

  if (person) {
    const day = today();
    let running = 0;
    const rows = entries(person).map(x => {
      running += x.a;
      const time = niceTime(timeOf(x));
      return { old: dayOf(x) < day, first: x.o ? 'Earlier' : shortDate(String(x.d)), sub: [x.o ? 'added ' + shortDate(String(x.d)) : time, paidLabel(x), x.n].filter(Boolean).join(', '), plus: Math.max(x.a, 0), minus: Math.min(x.a, 0), total: running, onTap: () => openEntry({ entry: x }) };
    });
    const fresh = rows.filter(r => !r.old).reverse(), past = rows.filter(r => r.old).reverse();
    const sums = tally([person], day, '9999', true);
    const earlier = sums.total - sums.plus - sums.minus;
    $('earlier').textContent = signed(earlier);
    $('earlier').className = tone(earlier);
    const todays = sign => { const n = rows.filter(r => !r.old && (sign > 0 ? r.plus : r.minus)).length; return n + (n === 1 ? ' entry' : ' entries'); };
    /* Today's collections, split by how they were paid. */
    const got = key => entries(person).filter(x => dayOf(x) === day).reduce((s, x) => s + (x[key] || 0), 0);
    const split = [got('u') && 'UPI ' + money(got('u')), got('c') && 'Cash ' + money(got('c'))].filter(Boolean).join(', ');
    summary(sums.plus, sums.minus, sums.total, { netNote: rows.length + (rows.length === 1 ? ' entry in all' : ' entries in all'), tpNote: split || todays(1), tmNote: todays(-1) });
    /* Until older entries are asked for, they are one carried-forward line. */
    const carried = past.length && !older ? [{ first: 'Carried forward', plus: 0, minus: 0, total: earlier }] : [];
    const list = [...fresh, ...(older ? past : carried)];
    if (list.length) nodes = table('Date, time', list);
    else empty = 'No entries yet. Tap Plus, Minus or the mic.';
    $('older').hidden = !past.length;
    $('older').textContent = older ? 'Hide older entries' : 'Show older entries (' + past.length + ')';
  } else if (calendar) {
    const found = drawCalendar();
    const rows = found.flatMap(p => p.items.map(x => ({ person: p, x })))
      .sort((a, b) => shownOn(b.x).localeCompare(shownOn(a.x)) || timeOf(b.x).localeCompare(timeOf(a.x)) || b.x.t - a.x.t)
      .map(({ person: p, x }) => ({
        first: shortDate(String(x.d)),
        sub: [niceTime(timeOf(x)), x.o ? 'earlier balance' : '', paidLabel(x), x.n].filter(Boolean).join(', '),
        plus: Math.max(x.a, 0), minus: Math.min(x.a, 0), total: x.total,
        onTap: () => { const { total, ...entry } = x; openEntry({ entry, of: p.id }); },
      }));
    if (rows.length) nodes = table('Date, time', rows);
    else empty = picked.who ? 'No entries in these dates.' : 'Choose a person to see their log.';
  } else if (reports) {
    const [from, to] = range();
    const result = tally(people, from, to);
    $('periodLabel').textContent = period === 'day' ? (anchor === today() ? 'Today, ' : '') + longDate(from) : shortDate(from) + ' to ' + shortDate(to);
    $('next').disabled = to >= today();
    for (const b of $('period').children) b.setAttribute('aria-pressed', b.dataset.mode === period);
    if (result.rows.length) nodes = table('Name', personRows(result, true));
    else empty = 'Nothing recorded up to this date.';
  } else {
    const q = $('search').hidden ? '' : $('search').value.trim().toLowerCase();
    const all = tally(people, today(), '9999', true);
    if (people.length) $('caption').textContent = 'Plus and Minus since 6 am today. Total includes earlier balance.';
    const shown = all.rows.filter(r => r.name.toLowerCase().includes(q));
    const groups = byLetter(shown);
    letters = groups.map(g => g.letter);
    if (shown.length) nodes = table('Name', groups.flatMap(g => personRows(g, true).map((row, i) => i ? row : { ...row, letter: g.letter })));
    else empty = q ? 'No name matches that search.' : 'Tap the mic and say “Ravi plus 500”.';
  }

  const section = { person: 'Entries', reports: 'Tally', ledger: people.length ? 'People' : '', calendar: '' }[screen];
  $('section').textContent = section;
  $('head').hidden = !section;
  dues(screen);
  $('table').replaceChildren(...nodes);
  index(letters);
  $('table').hidden = !nodes.length;
  $('empty').textContent = empty;
  $('empty').hidden = !empty;
  $('names').replaceChildren(...people.map(p => { const o = el('option'); o.value = p.name; return o; }));

  $('cal').hidden = !!person;
  if (!person) dockButton('cal', 'M5 6h14v14H5zM5 10h14M9 4v4M15 4v4', 'Calendar', '', view === 'calendar');
  if (person) {
    dockButton('left', '−', 'Minus', 'minus');
    dockButton('right', '+', 'Plus', 'plus');
  } else {
    dockButton('left', 'M5 5h14v14H5zM5 10h14M10 10v9', 'Ledger', '', view === 'ledger');
    dockButton('right', 'M6 19v-6M12 19V5M18 19v-9', 'Reports', '', view === 'reports');
  }
}
function disarm() { $('delPerson').textContent = 'Delete person'; delete $('delPerson').dataset.armed; }
function slideIn() { const a = $('app'); a.classList.remove('push'); void a.offsetWidth; a.classList.add('push'); }
function go(id) {
  current = id; if (id) picked.who = id; older = false; $('search').value = ''; disarm(); render(); slideIn(); scrollTo(0, 0);
  try { location.hash = id ? 'p-' + id : ''; } catch (e) { /* the back button is a convenience */ }
}
function showView(next) { view = next; render(); scrollTo(0, 0); }
function showReports() { period = asDate(today()).getDay() === 1 ? 'week' : 'day'; anchor = period === 'week' ? addDays(today(), -1) : today(); showView('reports'); }

/* ---------- sheets ---------- */
const FRAME = ['side', 'top', 'app', 'dock', 'rail'];
function show(id) {
  for (const s of document.querySelectorAll('.sheet')) { s.hidden = s.id !== id; s.style.transform = ''; }
  $('toast').hidden = true;
  $('scrim').hidden = false;
  for (const id of FRAME) $(id).inert = true;
}
function close() {
  if (listening) { listening = 0; voice.stop(); }
  $('scrim').hidden = true;
  for (const id of FRAME) $(id).inert = false;
  sheet = null;
}

/* ---------- calendar and export ---------- */
function drawCalendar() {
  const r = picked, day = today();
  if (r.who && !people.some(p => p.id === r.who)) r.who = '';
  /* A log always belongs to one person. Nothing is shown until one is chosen. */
  const person = people.find(p => p.id === r.who);
  const marked = new Set(person ? entries(person).map(shownOn) : []);
  $('monthLabel').textContent = format(r.month + '-01', { month: 'long', year: 'numeric' });
  $('monthNext').disabled = r.month >= day.slice(0, 7);
  $('days').replaceChildren(...monthDays(r.month).map(date => {
    if (!date) return el('span');
    const b = el('button', '', String(Number(date.slice(8))));
    b.type = 'button';
    b.disabled = date > istDate();
    b.classList.toggle('today', date === day);
    b.classList.toggle('has', marked.has(date));
    b.classList.toggle('in', date > r.from && date < r.to);
    b.classList.toggle('edge', date === r.from || date === r.to);
    b.setAttribute('aria-pressed', date >= r.from && date <= r.to);
    b.setAttribute('aria-label', longDate(date) + (marked.has(date) ? ', has entries' : ''));
    b.onclick = () => pick(date);
    return b;
  }));
  $('who').replaceChildren(...[{ id: '', name: 'Choose a person' }, ...[...people].sort((a, b) => String(a.name).localeCompare(String(b.name)))].map(p => { const o = el('option', '', p.name); o.value = p.id; return o; }));
  $('who').value = r.who;
  $('export').disabled = !person;
  $('rangeText').textContent = r.from === r.to ? longDate(r.from) + (r.picking ? '. Tap another date to make a range.' : '') : longDate(r.from) + ' to ' + longDate(r.to);
  return person ? details(people, r.from, r.to, r.who) : [];
}
/* First tap picks a day, the second makes a range, the third starts again. */
function pick(date) {
  const r = picked;
  if (r.picking) { [r.from, r.to] = date < r.from ? [date, r.from] : [r.from, date]; r.picking = false; }
  else { r.from = r.to = date; r.picking = true; }
  buzz();
  render();
}
function quick(kind) {
  const day = today();
  const first = people.filter(p => p.id === picked.who).flatMap(p => entries(p).map(shownOn)).sort()[0] || day;
  picked.from = kind === 'today' ? day : kind === 'week' ? weekStart(day) : kind === 'month' ? day.slice(0, 8) + '01' : first;
  picked.to = kind === 'all' ? istDate() : day;
  picked.month = day.slice(0, 7);
  picked.picking = false;
  render();
}
const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function exportLinks() {
  const digits = phoneDigits($('exportPhone').value), text = $('exportText').value, sms = plainText(text);
  $('exportErr').textContent = digits === null ? 'Enter a 10 digit mobile number, or + and the country code.' : '';
  const parts = smsParts(sms);
  $('smsCount').textContent = 'As SMS: about ' + parts + (parts === 1 ? ' message.' : ' messages. Your operator may charge for each.');
  if (digits === null) { $('smsSend').removeAttribute('href'); $('waSend').removeAttribute('href'); return; }
  $('smsSend').href = smsLink(digits, sms, IOS);
  $('waSend').href = whatsappLink(digits, text);
}
function openExport() {
  const person = people.find(p => p.id === picked.who);
  if (!person) return;
  $('exportNote').textContent = 'Only ' + person.name + '’s entries are included.';
  $('exportPhone').value = person.ph ? '+' + person.ph : '';
  $('exportText').value = buildRangeMessage(people, picked.from, picked.to, picked.who);
  exportLinks();
  show('exportSheet');
}
function copyFrom(id) {
  const manual = () => { $(id).select(); toast('Select all and copy the message.'); };
  if (!navigator.clipboard) return manual();
  navigator.clipboard.writeText($(id).value).then(() => toast('Message copied'), manual);
}

/* ---------- WhatsApp ---------- */
const sharer = () => people.find(p => p.id === share.id);
function shareLink() {
  const digits = phoneDigits($('phone').value);
  $('shareErr').textContent = digits === null ? 'Enter a 10 digit mobile number, or + and the country code.' : '';
  if (digits === null) $('send').removeAttribute('href'); else $('send').href = whatsappLink(digits, $('message').value);
}
function shareDraft() {
  const person = sharer();
  if (!person) return close();
  const from = share.period === 'week' ? weekStart(share.day) : share.day;
  const to = share.period === 'week' ? addDays(from, 6) : from;
  $('shareLabel').textContent = share.period === 'day' ? longDate(from) : shortDate(from) + ' to ' + shortDate(to);
  $('shareNext').disabled = to >= today();
  for (const b of $('sharePeriod').children) b.setAttribute('aria-pressed', b.dataset.mode === share.period);
  $('message').value = buildMessage(person, share.period, share.day);
  shareLink();
}
/* Start on the period being looked at in Reports, else the latest one worth sending. */
function defaultDay(person, mode) {
  if (view === 'reports' && mode === period) return anchor;
  const yesterday = addDays(today(), -1);
  if (mode === 'week') return asDate(today()).getDay() === 1 ? yesterday : today();
  return entries(person).some(x => dayOf(x) === today()) ? today() : yesterday;
}
function openShare() {
  const person = people.find(p => p.id === current);
  if (!person) return;
  const mode = view === 'reports' ? period : 'day';
  share = { id: person.id, period: mode, day: defaultDay(person, mode) };
  $('phone').value = person.ph ? '+' + person.ph : '';
  shareDraft();
  show('shareSheet');
}
/* Keep the number for next time. */
function rememberPhone() {
  const person = sharer(), digits = phoneDigits($('phone').value);
  if (person && digits !== null && digits !== (person.ph || '')) save(store.setPhone(person.id, digits));
}

/* ---------- morning totals and Monday tally ---------- */
function section(title, result) {
  const box = el('div', 'card table');
  box.append(...table('Name', personRows(result, false)));
  return [el('h3', '', title), box];
}
function brief() {
  const day = today();
  if (!store || !$('scrim').hidden || status === 'Not synced') return;
  let seen = briefed;
  try { seen = localStorage.getItem(SEEN) || briefed; } catch (e) { /* shown once per visit */ }
  if (seen === day) return;
  /* Decided once a day, so a back-dated entry never pops this up mid-use. */
  briefed = day;
  try { localStorage.setItem(SEEN, day); } catch (e) { /* shown once per visit */ }
  const yesterday = addDays(day, -1);
  const daily = tally(people, yesterday, yesterday);
  const collectNow = owing(people).filter(r => r.soon);
  if (!daily.rows.length && !collectNow.length) return;
  const parts = [];
  if (collectNow.length) {
    const box = el('div', 'dues');
    box.append(...collectNow.map(r => dueRow(r, () => { close(); go(r.id); })));
    parts.push(el('h3', '', 'Money to collect'), box);
  }
  if (daily.rows.length) parts.push(...section('Yesterday, ' + longDate(yesterday), daily));
  if (daily.rows.length && asDate(day).getDay() === 1) {
    const from = weekStart(yesterday);
    parts.push(...section('Last week, ' + shortDate(from) + ' to ' + shortDate(yesterday), tally(people, from, yesterday)));
  }
  const hour = new Date().getHours();
  $('greeting').textContent = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  $('brief').replaceChildren(...parts);
  show('briefSheet');
}

/* ---------- entry form ---------- */
function setSign(s) { sign = s; $('sPlus').setAttribute('aria-pressed', s > 0); $('sMinus').setAttribute('aria-pressed', s < 0); }
function hint() {
  if (!sheet || !sheet.named) { $('hint').textContent = ''; return; }
  const name = tidy($('fname').value), many = sheet.matches.length > 1 && !findPerson(name);
  $('hint').textContent = !name ? '' : many ? 'Several names match: ' + sheet.matches.join(', ') + '. Type the full name.'
    : findPerson(name) ? 'Adds to their existing balance.' : 'New person. Check the spelling.';
}
/* One form for every entry: new person, plus, minus, edit and spoken commands. */
function openEntry({ entry, direction = 0, heard, parsed, opening, of }) {
  if (entry && (entry.u || entry.c)) return openCollect({ entry, of });
  const person = people.find(p => p.id === current);
  const named = !entry && (!person || !!parsed);
  sheet = { entry, named, person: of || current, matches: parsed ? parsed.matches : [] };
  $('ftitle').textContent = entry ? 'Edit entry' : parsed ? 'Check and save' : person ? 'New entry' : 'Add person';
  $('heard').textContent = heard ? 'You said: “' + heard + '”' : '';
  $('lname').hidden = !named;
  $('fname').value = parsed ? parsed.name || (person ? person.name : '') : '';
  const paise = entry ? Math.abs(entry.a) : parsed ? parsed.paise : 0;
  $('famt').value = paise ? String(paise / 100) : '';
  $('fnote').value = entry ? entry.n || '' : parsed ? parsed.note : '';
  $('fdate').value = entry ? entry.d : istDate();
  $('fdate').max = istDate();
  $('ftime').value = entry ? timeOf(entry) : istTime();
  $('fold').checked = entry ? !!entry.o : !!(opening || (parsed && parsed.opening));
  $('lamt').textContent = named && !parsed ? 'Opening amount (optional)' : 'Amount';
  $('delEntry').hidden = !entry;
  setSign(entry ? Math.sign(entry.a) : parsed ? parsed.sign : direction);
  hint();
  const missing = parsed ? [!$('fname').value && 'a name', !sign && 'Plus or Minus', !paise && 'an amount'].filter(Boolean) : [];
  $('ferr').textContent = missing.length ? 'I did not catch ' + missing.join(', ') + '. Fill it in here.' : '';
  show('entrySheet');
  if (!parsed && !entry) (named ? $('fname') : $('famt')).focus();
}
const stored = x => { const { id, ...value } = x; return { ...value, h: timeOf(value), o: !!value.o, u: value.u || 0, c: value.c || 0 }; };
function submit(event) {
  event.preventDefault();
  if (!sheet) return;
  const fail = t => { $('ferr').textContent = t; };
  const raw = $('famt').value.replace(/[,\s₹]/g, '');
  const name = tidy($('fname').value);
  const found = sheet.named ? findPerson(name) : people.find(p => p.id === sheet.person);
  const addingPerson = sheet.named && !found;
  const empty = raw === '' && addingPerson && !$('heard').textContent;

  if (sheet.named && !name) return fail('Enter a name.');
  if (addingPerson && sheet.matches.length > 1 && sheet.matches.some(m => m.toLowerCase().startsWith(name.toLowerCase() + ' '))) return fail('Type the full name so it goes to the right person.');
  if (!empty && !/^(\d{1,10}(\.\d{0,2})?|\.\d{1,2})$/.test(raw)) return fail('Enter the amount as a number, like 1500 or 1500.50.');
  const paise = Math.round(Number(raw) * 100);
  if (!empty && !(paise > 0)) return fail('Enter an amount above zero.');
  if (!empty && !sign) return fail('Choose Plus or Minus.');
  if (!found && !sheet.named) return fail('This person was deleted on another device.');

  if ($('fdate').value > istDate()) return fail('The date cannot be in the future.');

  const before = sheet.entry;
  const value = { a: sign * paise, n: tidy($('fnote').value), d: $('fdate').value || istDate(), h: $('ftime').value || istTime(), o: $('fold').checked, u: 0, c: 0, t: before ? before.t : Date.now() };
  buzz();
  close();
  if (addingPerson) {
    const added = store.addPerson(name, empty ? {} : { [newId()]: value });
    save(added.done, 'Added ' + name + (empty ? '' : ' ' + signed(value.a)), () => store.removePerson(added.id));
  } else {
    const eid = before ? before.id : newId();
    save(store.setEntry(found.id, eid, value), 'Saved ' + signed(value.a) + ' for ' + found.name, () => store.setEntry(found.id, eid, before ? stored(before) : null));
  }
}

/* ---------- collecting money ---------- */
/* Saved as a plus entry that also remembers how much came by UPI (u) and in cash (c). */
const balanceOf = (person, without) => entries(person).reduce((s, x) => x.id === without ? s : s + x.a, 0);
const collectFor = () => people.find(p => p.id === $('cwho').value);
/* A typed amount in paise: 0 when empty, null when it is not a number. */
function amountIn(id) {
  const raw = $(id).value.replace(/[,\s₹]/g, '');
  if (!raw) return 0;
  return /^(\d{1,10}(\.\d{0,2})?|\.\d{1,2})$/.test(raw) ? Math.round(Number(raw) * 100) : null;
}
const fillValue = paise => paise ? String(paise / 100) : '';
function collectSum() {
  const person = collectFor(), got = (amountIn('upi') || 0) + (amountIn('cash') || 0);
  const owed = person ? Math.max(-balanceOf(person, collect.entry && collect.entry.id), 0) : 0;
  $('cowes').textContent = !person ? '' : owed ? person.name + ' owes you ' + money(owed) : person.name + ' does not owe you anything.';
  $('cowes').classList.toggle('minus', !!owed);
  $('csum').textContent = !person || !got ? '' : 'Collecting ' + money(got) + '. ' +
    (got < owed ? money(owed - got) + ' still owed.' : got > owed ? money(got - owed) + ' more than they owe.' : 'Nothing left to collect.');
  const fill = collect.spoken || owed;
  $('fills').hidden = !fill;
  $('allUpi').textContent = money(fill) + ' by UPI';
  $('allCash').textContent = money(fill) + ' in cash';
  $('allUpi').onclick = () => { $('upi').value = fillValue(fill); $('cash').value = ''; collectSum(); };
  $('allCash').onclick = () => { $('cash').value = fillValue(fill); $('upi').value = ''; collectSum(); };
}
function openCollect({ entry, of, heard, parsed }) {
  const named = parsed && parsed.name ? findPerson(parsed.name) : null;
  const id = of || (named && named.id) || current || '';
  collect = { entry, spoken: parsed ? parsed.amount : 0 };
  $('ctitle').textContent = entry ? 'Edit collection' : 'Collect money';
  $('cheard').textContent = heard ? 'You said: “' + heard + '”' : '';
  const choices = [{ id: '', name: 'Choose a person' }, ...[...people].sort((a, b) => String(a.name).localeCompare(String(b.name)))];
  $('cwho').replaceChildren(...choices.map(p => { const o = el('option', '', p.name); o.value = p.id; return o; }));
  $('cwho').value = id;
  $('cwhoRow').hidden = !!(entry || (current && !parsed));
  $('upi').value = fillValue(entry ? entry.u : parsed && parsed.upi);
  $('cash').value = fillValue(entry ? entry.c : parsed && parsed.cash);
  $('cnote').value = entry ? entry.n || '' : parsed ? parsed.note : '';
  $('cdate').value = entry ? entry.d : istDate();
  $('cdate').max = istDate();
  $('ctime').value = entry ? timeOf(entry) : istTime();
  $('cerr').textContent = collect.spoken ? 'You said ' + money(collect.spoken) + ' without UPI or cash. Choose one below.' : '';
  $('cdel').hidden = !entry;
  collectSum();
  show('collectSheet');
}
function submitCollect(event) {
  event.preventDefault();
  const fail = t => { $('cerr').textContent = t; };
  const person = collectFor(), u = amountIn('upi'), c = amountIn('cash');
  if (!person) return fail('Choose a person.');
  if (u === null || c === null) return fail('Enter each amount as a number, like 1500 or 1500.50.');
  if (!(u + c > 0)) return fail('Enter the amount under UPI, Cash, or both.');
  if ($('cdate').value > istDate()) return fail('The date cannot be in the future.');
  const before = collect.entry;
  const value = { a: u + c, u, c, n: tidy($('cnote').value), d: $('cdate').value || istDate(), h: $('ctime').value || istTime(), o: !!(before && before.o), t: before ? before.t : Date.now() };
  const eid = before ? before.id : newId();
  const left = -(balanceOf(person, eid) + value.a);
  buzz();
  close();
  save(store.setEntry(person.id, eid, value),
    'Collected ' + money(value.a) + ' from ' + person.name + ' (' + paidLabel(value) + '). ' + (left > 0 ? money(left) + ' still owed.' : 'Fully paid.'),
    () => store.setEntry(person.id, eid, before ? stored(before) : null));
}

/* ---------- voice and typing ---------- */
function fromText(text) {
  const here = people.find(p => p.id === current);
  const names = people.map(p => String(p.name));
  /* A collection needs someone already in the list; a new name goes to the ordinary form. */
  const paid = parseCollection(text, names, here && String(here.name));
  if (paid && (!paid.name || findPerson(paid.name) || paid.matches.length > 1)) return openCollect({ heard: text, parsed: paid });
  openEntry({ heard: text, parsed: parse(text, names, here && String(here.name)) });
}
function openTyping(help) {
  if (listening) { listening = 0; voice.stop(); }
  $('cmd').value = '';
  $('typeHelp').textContent = help || 'Name, plus or minus, amount, then an optional note.';
  show('typeSheet');
  $('cmd').focus();
}
function listen() {
  if (!voice) return openTyping('Voice is not available in this view. Tap your keyboard’s mic and speak here.');
  buzz();
  $('live').textContent = 'Listening…';
  show('listenSheet');
  $('stop').focus();
  const turn = listening = Date.now();
  voice.start(
    text => { if (listening === turn) $('live').textContent = text; },
    (text, error) => {
      if (listening !== turn) return; /* cancelled */
      listening = 0;
      if (text) return fromText(text);
      if (error === 'blocked') return openTyping('The microphone is blocked. Use your keyboard’s mic here.');
      if (error === 'unavailable') { voice = null; return openTyping('Voice is not available here. Use your keyboard’s mic.'); }
      close();
      toast(error ? 'Voice did not work. Try again.' : 'I did not hear anything.');
    });
}

/* ---------- theme ---------- */
function applyTheme(mode, accent) {
  if (mode === 'auto') delete root.dataset.mode; else root.dataset.mode = mode;
  root.dataset.accent = accent;
  for (const b of [...$('modes').children, ...$('sideModes').children]) b.setAttribute('aria-pressed', b.dataset.mode === mode);
  for (const b of $('accents').children) b.setAttribute('aria-pressed', b.dataset.accent === accent);
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(document.body).backgroundColor;
  try { localStorage.setItem('pricelog.look2', JSON.stringify([mode, accent])); } catch (e) { /* theme lasts for this visit */ }
}
let look = ['dark', 'purple'];
try { look = JSON.parse(localStorage.getItem('pricelog.look2')) || look; } catch (e) { /* keep the default */ }
applyTheme(...look);

/* ---------- clock and reset countdown (India time) ---------- */
function tick() {
  const now = new Date(Date.now() + 19800000); /* IST is UTC+5:30 all year */
  $('clock').textContent = now.toISOString().slice(11, 19) + ' IST';
  const left = (360 - (now.getUTCHours() * 60 + now.getUTCMinutes()) + 1440) % 1440 || 1440;
  $('resets').textContent = 'Plus and Minus reset in ' + Math.floor(left / 60) + ' h ' + (left % 60) + ' min';
}
setInterval(tick, 1000);
tick();

/* ---------- touch ---------- */
/* Tap or slide along the letters, as in Contacts. */
function scrub(e) {
  const under = document.elementFromPoint(e.clientX, e.clientY);
  if (under && under.parentNode === $('rail')) jump(under.textContent);
}
$('rail').onpointerdown = e => { $('rail').setPointerCapture(e.pointerId); buzz(); scrub(e); };
$('rail').onpointermove = e => { if ($('rail').hasPointerCapture(e.pointerId)) scrub(e); };
/* iOS-style grabber: drag a sheet down to close it. */
for (const s of document.querySelectorAll('.sheet')) {
  const grab = el('div', 'grab');
  let from = null;
  grab.onpointerdown = e => { from = e.clientY; grab.setPointerCapture(e.pointerId); };
  grab.onpointermove = e => { if (from !== null) s.style.transform = 'translateY(' + Math.max(0, e.clientY - from) + 'px)'; };
  grab.onpointerup = e => { const far = from !== null && e.clientY - from > 90; from = null; s.style.transform = ''; if (far) close(); };
  grab.onpointercancel = () => { from = null; s.style.transform = ''; };
  s.prepend(grab);
}

/* ---------- events ---------- */
$('mic').onclick = listen;
$('stop').onclick = () => voice.stop();
$('typeInstead').onclick = () => openTyping();
$('left').onclick = () => current ? openEntry({ direction: -1 }) : showView('ledger');
$('right').onclick = () => current ? openEntry({ direction: 1 }) : showReports();
$('addPerson').onclick = () => openEntry({ direction: 1 });
$('addOld').onclick = () => openEntry({ opening: true });
$('older').onclick = () => { older = !older; render(); };
$('typeSheet').onsubmit = e => { e.preventDefault(); const t = tidy($('cmd').value); if (t) fromText(t); };
$('entrySheet').onsubmit = submit;
$('dueSheet').onsubmit = e => { e.preventDefault(); if (saveDue()) { const note = !$('toast').hidden; close(); if (note) $('toast').hidden = false; } };
$('ddate').oninput = dueLink;
$('dquick').onclick = e => { const b = e.target.closest('button'); if (b) { $('ddate').value = addDays(today(), Number(b.dataset.days)); dueLink(); } };
/* A plain link: the date is saved, then the phone opens the calendar. */
$('dcal').onclick = e => { if (!$('dcal').hasAttribute('href') || !saveDue()) e.preventDefault(); };
$('dclear').onclick = () => {
  const person = people.find(p => p.id === dueFor);
  close();
  if (person) { const before = person.due; save(store.setDue(person.id, null), 'Pay date removed', () => store.setDue(person.id, before)); }
};
$('collectSheet').onsubmit = submitCollect;
for (const id of ['upi', 'cash']) $(id).oninput = () => { $('cerr').textContent = ''; collectSum(); };
$('cwho').onchange = () => { $('cerr').textContent = ''; collectSum(); };
$('cdel').onclick = () => {
  const person = collectFor(), entry = collect.entry;
  close();
  save(store.setEntry(person.id, entry.id, null), 'Entry deleted', () => store.setEntry(person.id, entry.id, stored(entry)));
};
$('fname').oninput = hint;
$('sPlus').onclick = () => setSign(1);
$('sMinus').onclick = () => setSign(-1);
$('delEntry').onclick = () => {
  const { person, entry } = sheet;
  close();
  save(store.setEntry(person, entry.id, null), 'Entry deleted', () => store.setEntry(person, entry.id, stored(entry)));
};
$('delPerson').onclick = () => {
  const b = $('delPerson');
  if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = 'Tap again to delete this person and all entries'; return; }
  const id = current;
  go(null);
  save(store.removePerson(id), 'Person deleted');
};
$('period').onclick = e => {
  const b = e.target.closest('button');
  if (b) { period = b.dataset.mode; anchor = today(); render(); }
};
const step = direction => { anchor = addDays(anchor, direction * (period === 'day' ? 1 : 7)); if (anchor > today()) anchor = today(); render(); };
$('prev').onclick = () => step(-1);
$('next').onclick = () => step(1);
$('openReports').onclick = () => { close(); go(null); showReports(); };
$('share').onclick = openShare;
$('sharePeriod').onclick = e => {
  const b = e.target.closest('button');
  if (!b || !sharer()) return;
  share.period = b.dataset.mode;
  share.day = defaultDay(sharer(), share.period);
  shareDraft();
};
const shareStep = direction => { share.day = addDays(share.day, direction * (share.period === 'day' ? 1 : 7)); if (share.day > today()) share.day = today(); shareDraft(); };
$('sharePrev').onclick = () => shareStep(-1);
$('shareNext').onclick = () => shareStep(1);
$('phone').oninput = shareLink;
$('message').oninput = shareLink;
/* A plain link, so phones and Claude pages hand it to WhatsApp. Nothing is sent until you press send there. */
$('send').onclick = e => { if (!$('send').hasAttribute('href')) return e.preventDefault(); rememberPhone(); };
$('copy').onclick = () => {
  rememberPhone();
  copyFrom('message');
};
$('cal').onclick = () => showView('calendar');
$('monthPrev').onclick = () => { picked.month = addMonths(picked.month, -1); render(); };
$('monthNext').onclick = () => { picked.month = addMonths(picked.month, 1); render(); };
$('quick').onclick = e => { const b = e.target.closest('button'); if (b) quick(b.dataset.range); };
$('who').onchange = () => { picked.who = $('who').value; render(); };
$('export').onclick = openExport;
$('exportPhone').oninput = exportLinks;
$('exportText').oninput = exportLinks;
for (const id of ['smsSend', 'waSend']) $(id).onclick = e => { if (!$(id).hasAttribute('href')) e.preventDefault(); };
$('exportCopy').onclick = () => copyFrom('exportText');
$('themeBtn').onclick = () => show('themeSheet');
$('modes').onclick = e => { const b = e.target.closest('button'); if (b) applyTheme(b.dataset.mode, root.dataset.accent); };
$('accents').onclick = e => { const b = e.target.closest('button'); if (b) applyTheme(root.dataset.mode || 'auto', b.dataset.accent); };
for (const b of document.querySelectorAll('.close')) b.onclick = close;
$('scrim').onclick = e => { if (e.target === $('scrim')) close(); };
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('scrim').hidden) close(); });
$('back').onclick = () => go(null);
$('search').oninput = () => { if (current) { const q = $('search').value; go(null); $('search').value = q; } view = 'ledger'; render(); };
/* On wide screens the search box lives in the sidebar, as the first thing there. */
const wide = matchMedia('(min-width: 900px)');
function placeSearch() {
  if (wide.matches) $('sideSearch').append($('search')); else $('app').insertBefore($('search'), $('head'));
  render();
}
wide.addEventListener('change', placeSearch);
placeSearch();
for (const b of document.querySelectorAll('.nav[data-go]')) b.onclick = () => {
  if (current) go(null);
  if (b.dataset.go === 'reports') showReports(); else showView(b.dataset.go);
};
$('sideAdd').onclick = $('deskAdd').onclick = () => { if (current) go(null); openEntry({ direction: 1 }); };
$('deskMic').onclick = listen;
$('deskPlus').onclick = () => openEntry({ direction: 1 });
$('deskMinus').onclick = () => openEntry({ direction: -1 });
$('sideTheme').onclick = () => show('themeSheet');
$('sideModes').onclick = e => { const b = e.target.closest('button'); if (b) applyTheme(b.dataset.mode, root.dataset.accent); };
addEventListener('hashchange', () => {
  const id = location.hash.startsWith('#p-') ? location.hash.slice(3) : null;
  if (id !== current) { current = id; older = false; close(); disarm(); render(); }
});
/* A page left open overnight still shows the morning totals. */
/* At 6 am the day's figures start again from zero. Nothing is deleted. */
function newDay() {
  const day = today();
  if (day !== shownDay) { if (anchor === shownDay) anchor = day; shownDay = day; older = false; render(); }
  brief();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) { newDay(); render(); } });
setInterval(newDay, 30000);

/* ---------- start ---------- */
const fail = text => { $('empty').hidden = false; $('empty').textContent = text; };
/* Installable from a real website. Claude pages manage this themselves. */
if (!window.claude && location.protocol === 'https:') document.head.append(Object.assign(el('link'), { rel: 'manifest', href: 'manifest.webmanifest' }));
async function start() {
  const slow = setTimeout(() => fail('Still trying to reach your saved data. Check your connection.'), 10000);
  try {
    const opened = await openStore();
    if (location.hash.startsWith('#p-')) current = location.hash.slice(3);
    opened.subscribe((list, state) => {
      clearTimeout(slow);
      store = opened; people = list; status = state;
      for (const id of ['left', 'cal', 'mic', 'right', 'addPerson', 'deskMic', 'deskPlus', 'deskMinus', 'deskAdd', 'sideAdd']) $(id).disabled = false;
      for (const b of document.querySelectorAll('.nav[data-go]')) b.disabled = false;
      render();
      brief();
    }, message => { clearTimeout(slow); fail(message); });
  } catch (e) {
    clearTimeout(slow);
    fail(e.message === 'signed-out' ? 'Saving is unavailable. Open this page while signed in to Claude.' : 'Your data could not be loaded. Reload the page.');
  }
}
start();
openVoice().then(v => { voice = v; }).catch(() => {});
})();
