const test = require('node:test');
const assert = require('node:assert');
const { buildRangeMessage, plainText, smsParts, smsLink, buildMessage, phoneDigits, whatsappLink } = require('../js/message.js');

const ravi = { name: 'Ravi', e: {
  1: { a: 100000, d: '2026-12-06', h: '10:00', t: 1 },
  2: { a: 150000, d: '2026-12-09', h: '10:15', t: 2, n: 'cement' },
  3: { a: -40050, d: '2026-12-13', h: '18:40', t: 3 },
} };

test('daily message lists the day and carries the earlier balance', () => {
  const text = buildMessage(ravi, 'day', '2026-12-13');
  for (const line of ['6:40 pm: −₹400.50', 'Earlier balance: +₹2,500', 'Plus: ₹0', 'Minus: ₹400.50', '*Total: +₹2,099.50*']) {
    assert.ok(text.split('\n').includes(line), line + '\n' + text);
  }
});

test('weekly message covers Monday to Sunday only', () => {
  const text = buildMessage(ravi, 'week', '2026-12-10');
  assert.match(text, /10:15 am: \+₹1,500 \(cement\)/);
  assert.match(text, /Earlier balance: \+₹1,000/);
  assert.doesNotMatch(text, /10:00 am/);
});

test('Indian numbers get the country code', () => {
  for (const n of ['98765 43210', '098765-43210', '919876543210', '+91 98765 43210']) assert.strictEqual(phoneDigits(n), '919876543210');
  assert.strictEqual(phoneDigits(''), '');
  for (const n of ['12345', 'abc', '98765 4321']) assert.strictEqual(phoneDigits(n), null);
});

test('the link carries the whole message', () => {
  assert.strictEqual(whatsappLink('919876543210', 'a & b\n'), 'https://wa.me/919876543210?text=a%20%26%20b%0A');
});

test('a range export has each person separately and no combined total', () => {
  const text = buildRangeMessage([{ id: 'r', ...ravi }, { id: 's', name: 'Suresh', e: { 1: { a: -500, d: '2026-12-09', h: '11:00', t: 1 } } }], '2026-12-07', '2026-12-13');
  assert.match(text, /^Log, 7 Dec 2026 to 13 Dec 2026\n\nRavi\n/);
  assert.strictEqual(text.match(/^Total: /gm).length, 2);
});

test('SMS text avoids characters that shorten each part', () => {
  assert.strictEqual(smsParts(plainText('+₹5 −₹2\n'.repeat(10))), 1);
  assert.strictEqual(smsParts('₹'.repeat(80)), 2);
  assert.strictEqual(smsLink('919876543210', 'a b', false), 'sms:+919876543210?body=a%20b');
  assert.strictEqual(smsLink('', 'x', true), 'sms:&body=x');
});

const { paidLabel } = require('../js/message.js');
test('a collection says how it was paid, in the lists and in shared logs', () => {
  assert.deepStrictEqual([paidLabel({ u: 30000, c: 20000 }), paidLabel({ u: 1 }), paidLabel({ c: 1 }), paidLabel({})], ['UPI ₹300 + Cash ₹200', 'UPI', 'Cash', '']);
  const p = { name: 'Ravi', e: { 1: { a: 50000, u: 30000, c: 20000, d: '2026-12-13', h: '10:00', t: 1 } } };
  assert.match(buildMessage(p, 'day', '2026-12-13'), /\+₹500 \(UPI ₹300 \+ Cash ₹200\)/);
});
