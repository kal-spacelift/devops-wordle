function scoreRound({ won, guessesCount, hintsUsed }) {
  if (!won) return 0;
  return Math.max(0, (7 - guessesCount) * 10 - hintsUsed * 15);
}

function colorGuess(guess, answer) {
  const result = ['absent', 'absent', 'absent', 'absent', 'absent'];
  const answerArr = answer.split('');
  const guessArr = guess.split('');
  for (let i = 0; i < 5; i++) {
    if (guessArr[i] === answerArr[i]) {
      result[i] = 'correct';
      answerArr[i] = null;
    }
  }
  for (let i = 0; i < 5; i++) {
    if (result[i] === 'correct') continue;
    const idx = answerArr.indexOf(guessArr[i]);
    if (idx !== -1) {
      result[i] = 'present';
      answerArr[idx] = null;
    }
  }
  return result;
}

module.exports = { scoreRound, colorGuess };
