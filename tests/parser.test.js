const test = require('node:test');
const assert = require('node:assert');
const { parse } = require('../js/parser.js');

const names = ['Ravi Kumar', 'Suresh'];
const cases = [
  ['Ravi Kumar plus 500 for cement.', 'Ravi Kumar', 1, 500, 'cement'],
  ['Ravi minus 200', 'Ravi Kumar', -1, 200, ''],
  ['Add minus two thousand five hundred to Suresh for steel rods', 'Suresh', -1, 2500, 'steel rods'],
  ['Manju plus 1.5 lakh', 'Manju', 1, 150000, ''],
  ['Suresh plus ₹1,25,000', 'Suresh', 1, 125000, ''],
  ['Suresh -750', 'Suresh', -1, 750, ''],
  ['plus five hundred and fifty rupees for Anil', 'Anil', 1, 550, ''],
  ['Suresh plus 300 for 2 bags cement', 'Suresh', 1, 300, '2 bags cement'],
  ['Suresh minus twenty five', 'Suresh', -1, 25, ''],
  ['Suresh 400', 'Suresh', 0, 400, ''],
];

for (const [said, name, sign, amount, note] of cases) {
  test(said, () => {
    const r = parse(said, names);
    assert.deepStrictEqual([r.name, r.sign, r.paise / 100, r.note], [name, sign, amount, note]);
  });
}

test('on a person screen the words after the amount are a note', () => {
  const r = parse('plus 500 for sand', names, 'Ravi Kumar');
  assert.deepStrictEqual([r.name, r.note], ['Ravi Kumar', 'sand']);
});

test('old balance marks an earlier balance', () => {
  for (const said of ['Ravi old balance plus 5000', 'Ravi earlier plus 5000', 'Ravi Kumar previous balance plus 5000']) {
    const r = parse(said, names);
    assert.deepStrictEqual([r.name, r.sign, r.paise, r.note, r.opening], ['Ravi Kumar', 1, 500000, '', true], said);
  }
  assert.strictEqual(parse('Suresh plus 5 for old pipes', names).opening, false);
});

test('a first name shared by two people is reported as ambiguous', () => {
  assert.strictEqual(parse('Ravi plus 5', ['Ravi Kumar', 'Ravi Shankar']).matches.length, 2);
});

const { parseCollection } = require('../js/parser.js');
for (const [said, name, upi, cash, amount] of [
  ['Ravi paid 300 UPI and 200 cash', 'Ravi Kumar', 300, 200, 0],
  ['collected 500 cash from Suresh', 'Suresh', 0, 500, 0],
  ['Suresh UPI 1,200 cash 300', 'Suresh', 1200, 300, 0],
  ['Ravi Kumar plus two thousand by G Pay', 'Ravi Kumar', 2000, 0, 0],
  ['received 750 in U P I from Ravi', 'Ravi Kumar', 750, 0, 0],
  ['collected 500 from Suresh', 'Suresh', 0, 0, 500],
]) {
  test('collection: ' + said, () => {
    const r = parseCollection(said, names);
    assert.deepStrictEqual([r.name, r.upi / 100, r.cash / 100, r.amount / 100], [name, upi, cash, amount]);
  });
}
test('a collection on a person screen belongs to them', () => {
  assert.strictEqual(parseCollection('200 cash', names, 'Suresh').name, 'Suresh');
});
test('ordinary entries and money paid out are not collections', () => {
  for (const said of ['Ravi plus 500 for cement', 'Ravi minus 500 cash', 'paid Suresh 200']) assert.strictEqual(parseCollection(said, names), null, said);
});
