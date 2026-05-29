const test = require('node:test');
const assert = require('node:assert/strict');
const { isProfane, normalize } = require('../src/profanity');

test('normalize: leet replacements and strip non-alpha', () => {
  assert.equal(normalize('H1tler'), 'hitler');
  assert.equal(normalize('n1gg4'), 'nigga');
  assert.equal(normalize('f.u.c.k'), 'fuck');
  assert.equal(normalize('$h17'), 'shit');
  assert.equal(normalize('K@L'), 'kal');
  assert.equal(normalize('ops42'), 'opsa2'.replace(/[^a-z]/g, ''));
});

test('rejects obvious profanity and common misspellings', () => {
  const rejects = ['fuk', 'fukin', 'n1gga', 'h1tler', 'btch', 'bich', 'f.u.c.k'];
  for (const r of rejects) {
    assert.equal(isProfane(r), true, `expected "${r}" to be rejected`);
  }
});

test('accepts benign names', () => {
  const accepts = ['kal', 'ops42', 'dev-1'];
  for (const a of accepts) {
    assert.equal(isProfane(a), false, `expected "${a}" to be accepted`);
  }
});
