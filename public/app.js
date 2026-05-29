(function () {
  'use strict';

  const api = {
    async session(username) {
      const r = await fetch('/api/session', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ username }),
      });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(body.error || 'Sign-in failed');
      return body;
    },
    async newWord() {
      const r = await fetch('/api/word', { credentials: 'same-origin' });
      if (!r.ok) throw new Error('Could not start round');
      return r.json();
    },
    async guess(wordId, guess) {
      const r = await fetch('/api/guess', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ word_id: wordId, guess }),
      });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(body.error || 'Guess failed');
      return body;
    },
    async hint(wordId, revealedPositions) {
      const r = await fetch('/api/hint', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ word_id: wordId, revealed_positions: revealedPositions }),
      });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(body.error || 'Hint failed');
      return body;
    },
    async round(payload) {
      const r = await fetch('/api/round', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(payload),
      });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(body.error || 'Could not save round');
      return body;
    },
    async leaderboard() {
      const r = await fetch('/api/leaderboard', { credentials: 'same-origin' });
      if (!r.ok) throw new Error('Leaderboard failed');
      return r.json();
    },
  };

  const NAME_RE = /^[a-zA-Z0-9_-]+$/;

  let username = '';
  let totalScore = 0;
  let currentStreak = 0;
  let bestStreak = 0;

  let wordId = null;
  let answerLength = 5;
  let currentRow = 0;
  let currentGuess = '';
  let gameOver = false;
  let hintsUsed = 0;
  const guesses = [];
  const correctPositions = new Set();
  const keyStates = {};
  let submitting = false;

  const grid = document.getElementById('dw-grid');
  const keyboard = document.getElementById('dw-keyboard');
  const status = document.getElementById('dw-status');
  const scoreEl = document.getElementById('dw-score');
  const streakEl = document.getElementById('dw-streak');
  const bestEl = document.getElementById('dw-best');
  const userDisplay = document.getElementById('dw-user-display');
  const nameModal = document.getElementById('dw-name-modal');
  const nameInput = document.getElementById('dw-name-input');
  const nameError = document.getElementById('dw-name-error');
  const nameSubmit = document.getElementById('dw-name-submit');
  const gameEl = document.getElementById('dw-game');
  const hintBtn = document.getElementById('dw-hint');
  const resetBtn = document.getElementById('dw-reset');
  const refreshBtn = document.getElementById('dw-refresh');
  const lbBody = document.getElementById('dw-lb-body');

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  function buildGrid() {
    grid.innerHTML = '';
    for (let r = 0; r < 6; r++) {
      const row = document.createElement('div');
      row.className = 'dw-row';
      for (let c = 0; c < 5; c++) {
        const tile = document.createElement('div');
        tile.className = 'dw-tile';
        tile.id = 'dw-tile-' + r + '-' + c;
        row.appendChild(tile);
      }
      grid.appendChild(row);
    }
  }

  function buildKeyboard() {
    const letterRows = [
      ['Q','W','E','R','T','Y','U','I','O','P'],
      ['A','S','D','F','G','H','J','K','L'],
      ['Z','X','C','V','B','N','M'],
    ];
    keyboard.innerHTML = '';
    letterRows.forEach((rowKeys) => {
      const rowEl = document.createElement('div');
      rowEl.className = 'dw-kb-row';
      rowKeys.forEach((k) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'dw-key';
        btn.textContent = k;
        btn.dataset.key = k;
        btn.addEventListener('click', () => handleKey(k));
        rowEl.appendChild(btn);
      });
      keyboard.appendChild(rowEl);
    });
    const actionRow = document.createElement('div');
    actionRow.className = 'dw-action-row';
    [['ENTER','Enter'], ['BACK','Back']].forEach(([key, label]) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'dw-key';
      btn.textContent = label;
      btn.dataset.key = key;
      btn.addEventListener('click', () => handleKey(key));
      actionRow.appendChild(btn);
    });
    keyboard.appendChild(actionRow);
  }

  function setStatus(text, kind) {
    status.textContent = text;
    status.className = 'dw-status' + (kind ? ' ' + kind : '');
  }

  function updateCurrentRow() {
    for (let c = 0; c < 5; c++) {
      const tile = document.getElementById('dw-tile-' + currentRow + '-' + c);
      if (!tile) continue;
      const ch = currentGuess[c] || '';
      tile.textContent = ch;
      tile.classList.toggle('filled', !!ch);
    }
  }

  function paintRow(row, guess, result) {
    const priority = { absent: 0, present: 1, correct: 2 };
    for (let i = 0; i < 5; i++) {
      const tile = document.getElementById('dw-tile-' + row + '-' + i);
      if (!tile) continue;
      tile.textContent = guess[i];
      tile.classList.add(result[i]);
      const letter = guess[i];
      const cur = keyStates[letter];
      if (!cur || priority[result[i]] > priority[cur]) keyStates[letter] = result[i];
      if (result[i] === 'correct') correctPositions.add(i);
    }
    updateKeyboard();
  }

  function updateKeyboard() {
    document.querySelectorAll('.dw-key').forEach((btn) => {
      const key = btn.dataset.key;
      btn.classList.remove('correct','present','absent');
      if (keyStates[key]) btn.classList.add(keyStates[key]);
    });
  }

  function handleKey(key) {
    if (!username || gameOver || submitting) return;
    if (key === 'ENTER') return submitGuess();
    if (key === 'BACK') {
      currentGuess = currentGuess.slice(0, -1);
      updateCurrentRow();
      return;
    }
    if (currentGuess.length >= 5) return;
    if (!/^[A-Z]$/.test(key)) return;
    currentGuess += key;
    updateCurrentRow();
  }

  async function submitGuess() {
    if (currentGuess.length !== 5) { setStatus('Need 5 letters'); return; }
    if (!wordId) { setStatus('Start a new round'); return; }
    submitting = true;
    let res;
    try {
      res = await api.guess(wordId, currentGuess);
    } catch (e) {
      setStatus(e.message || 'Network error');
      submitting = false;
      return;
    }
    const guess = currentGuess;
    paintRow(currentRow, guess, res.result);
    guesses.push(guess);

    if (res.won) {
      gameOver = true;
      const guessesUsed = guesses.length;
      try {
        const saved = await api.round({
          word_id: wordId,
          guesses,
          hints_used: hintsUsed,
          won: true,
        });
        totalScore = saved.total_score;
        currentStreak = saved.current_streak;
        bestStreak = saved.best_streak;
        updateStats();
        setStatus('Win in ' + guessesUsed + ' — +' + saved.round_score + ' points', 'win');
        renderLeaderboard();
      } catch (e) {
        setStatus(e.message || 'Save failed', 'lose');
      }
      submitting = false;
      return;
    }

    currentRow++;
    currentGuess = '';
    if (currentRow >= 6) {
      gameOver = true;
      try {
        const saved = await api.round({
          word_id: wordId,
          guesses,
          hints_used: hintsUsed,
          won: false,
        });
        totalScore = saved.total_score;
        currentStreak = saved.current_streak;
        bestStreak = saved.best_streak;
        updateStats();
        setStatus('Word was ' + saved.answer + ' — streak reset', 'lose');
        renderLeaderboard();
      } catch (e) {
        setStatus(e.message || 'Save failed', 'lose');
      }
    } else {
      const left = 6 - currentRow;
      setStatus(left + ' ' + (left === 1 ? 'guess' : 'guesses') + ' left');
    }
    submitting = false;
  }

  async function useHint() {
    if (!username || gameOver || submitting) return;
    if (hintsUsed >= 1) { setStatus('Only one hint per round', 'hint'); return; }
    if (!wordId) return;
    try {
      const revealed = Array.from(correctPositions);
      const res = await api.hint(wordId, revealed);
      hintsUsed++;
      setStatus('Hint: letter ' + (res.position + 1) + ' is "' + res.letter + '"', 'hint');
    } catch (e) {
      setStatus(e.message || 'Hint failed', 'hint');
    }
  }

  function updateStats() {
    scoreEl.textContent = totalScore;
    streakEl.textContent = currentStreak;
    bestEl.textContent = bestStreak;
  }

  async function renderLeaderboard() {
    let list = [];
    try { list = await api.leaderboard(); } catch (e) { return; }
    lbBody.innerHTML = '';
    if (!list || list.length === 0) {
      lbBody.innerHTML = '<tr><td colspan="3" class="dw-lb-empty">Nothing yet — win a round</td></tr>';
      return;
    }
    list.forEach((entry, i) => {
      const row = document.createElement('tr');
      if (entry.username === username) row.className = 'self';
      row.innerHTML =
        '<td>' + (i + 1) + '</td>' +
        '<td>' + escapeHtml(entry.username) + '</td>' +
        '<td>' + entry.total_score + '</td>';
      lbBody.appendChild(row);
    });
  }

  async function startGame() {
    gameOver = false;
    currentRow = 0;
    currentGuess = '';
    hintsUsed = 0;
    guesses.length = 0;
    correctPositions.clear();
    for (const k in keyStates) delete keyStates[k];
    buildGrid();
    updateKeyboard();
    setStatus('Loading new round…');
    try {
      const w = await api.newWord();
      wordId = w.word_id;
      answerLength = w.length;
      setStatus('Guess the five-letter DevOps term');
    } catch (e) {
      setStatus(e.message || 'Could not start round', 'lose');
    }
  }

  function unlockGame() {
    nameModal.style.display = 'none';
    gameEl.classList.remove('dw-locked');
    userDisplay.innerHTML = 'Playing as <strong>' + escapeHtml(username) + '</strong> <a id="dw-change-name" role="button" tabindex="0">change</a>';
    const changeLink = document.getElementById('dw-change-name');
    changeLink.addEventListener('click', () => {
      nameModal.style.display = '';
      nameInput.value = username;
      nameInput.focus();
    });
    updateStats();
    startGame();
    renderLeaderboard();
  }

  function clientValidateName(raw) {
    if (typeof raw !== 'string') return 'Username required';
    const name = raw.trim();
    if (name.length < 2) return 'At least 2 characters';
    if (name.length > 6) return '6 characters max';
    if (!NAME_RE.test(name)) return 'Letters, numbers, _ or - only';
    return null;
  }

  async function trySubmitName() {
    const raw = nameInput.value;
    const localErr = clientValidateName(raw);
    if (localErr) { nameError.textContent = localErr; return; }
    nameError.textContent = '';
    try {
      const user = await api.session(raw.trim());
      username = user.username;
      totalScore = user.total_score || 0;
      currentStreak = user.current_streak || 0;
      bestStreak = user.best_streak || 0;
      unlockGame();
    } catch (e) {
      nameError.textContent = e.message || 'Sign-in failed';
    }
  }

  nameSubmit.addEventListener('click', trySubmitName);
  nameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); trySubmitName(); }
  });
  hintBtn.addEventListener('click', useHint);
  resetBtn.addEventListener('click', startGame);
  refreshBtn.addEventListener('click', renderLeaderboard);
  refreshBtn.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); renderLeaderboard(); }
  });

  document.addEventListener('keydown', (e) => {
    if (!username || nameModal.style.display !== 'none') return;
    if (e.key === 'Enter') { e.preventDefault(); handleKey('ENTER'); }
    else if (e.key === 'Backspace') { e.preventDefault(); handleKey('BACK'); }
    else if (/^[a-zA-Z]$/.test(e.key)) { handleKey(e.key.toUpperCase()); }
  });

  buildKeyboard();
  nameInput.focus();
  renderLeaderboard();
  setInterval(() => { renderLeaderboard(); }, 10000);
})();
