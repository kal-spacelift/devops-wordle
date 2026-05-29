const test = require('node:test');
const assert = require('node:assert/strict');
const { scoreRound, colorGuess } = require('../src/scoring');

test('score formula matches the brief', () => {
  assert.equal(scoreRound({ won: true, guessesCount: 1, hintsUsed: 0 }), 60);
  assert.equal(scoreRound({ won: true, guessesCount: 6, hintsUsed: 0 }), 10);
  assert.equal(scoreRound({ won: true, guessesCount: 3, hintsUsed: 1 }), 25);
  assert.equal(scoreRound({ won: false, guessesCount: 6, hintsUsed: 1 }), 0);
});

test('score never goes negative', () => {
  // win in 6 with a hint = (1*10) - 15 = -5, clamped to 0
  assert.equal(scoreRound({ won: true, guessesCount: 6, hintsUsed: 1 }), 0);
});

test('colorGuess: exact, partial, absent with duplicate letter handling', () => {
  assert.deepEqual(
    colorGuess('CACHE', 'CACHE'),
    ['correct','correct','correct','correct','correct']
  );
  assert.deepEqual(
    colorGuess('CACHE', 'STACK'),
    ['present','present','absent','absent','absent']
  );
  assert.deepEqual(
    colorGuess('KAFKA', 'KAFKA'),
    ['correct','correct','correct','correct','correct']
  );
  // KKAAA vs KAFKA: first K is correct (pos 0); second K is present (matches pos 3);
  // A at pos 2 is present (matches pos 1); A at pos 3 has no remaining A; A at pos 4 is correct.
  assert.deepEqual(
    colorGuess('KKAAA', 'KAFKA'),
    ['correct','present','present','absent','correct']
  );
});
