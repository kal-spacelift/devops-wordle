const crypto = require('crypto');
const { pickRandom } = require('./words');

const TTL_MS = (parseInt(process.env.WORD_TTL_SECONDS, 10) || 600) * 1000;
const store = new Map();

function sweep() {
  const now = Date.now();
  for (const [id, entry] of store) {
    if (entry.expiresAt <= now) store.delete(id);
  }
}

function issue() {
  sweep();
  const id = crypto.randomUUID();
  const word = pickRandom();
  store.set(id, { word, expiresAt: Date.now() + TTL_MS });
  return { word_id: id, word };
}

function lookup(id) {
  if (!id) return null;
  const entry = store.get(id);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    store.delete(id);
    return null;
  }
  return entry.word;
}

function consume(id) {
  const word = lookup(id);
  if (word) store.delete(id);
  return word;
}

function size() {
  return store.size;
}

module.exports = { issue, lookup, consume, size };
