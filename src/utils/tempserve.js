const crypto = require('crypto');

const store = new Map(); // token -> { buf, mime }

// Guarda un archivo en memoria unos segundos y devuelve su token
function putTemp(buf, mime = 'image/jpeg', ttlMs = 90 * 1000) {
  const token = crypto.randomBytes(16).toString('hex');
  store.set(token, { buf, mime });
  const timer = setTimeout(() => store.delete(token), ttlMs);
  if (timer.unref) timer.unref();
  return token;
}

function getTemp(token) {
  return store.get(token) || null;
}

function dropTemp(token) {
  store.delete(token);
}

module.exports = { putTemp, getTemp, dropTemp };
