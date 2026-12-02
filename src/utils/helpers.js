const fs = require('fs');
const path = require('path');
const config = require('../config');

const USERS_PATH = path.join(__dirname, '..', 'database', 'users.json');

// ---------- Números ----------
function jidToNumber(jid = '') {
  return String(jid).split('@')[0].split(':')[0].replace(/\D/g, '');
}

function formatNumber(number) {
  return String(number || '').replace(/\D/g, '');
}

function numberToJid(number) {
  return `${formatNumber(number)}@s.whatsapp.net`;
}

function isOwnerNumber(number) {
  return config.owner.includes(formatNumber(number));
}

// ---------- Tiempo ----------
function runtime(seconds) {
  seconds = Math.floor(seconds);
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const parts = [];
  if (d) parts.push(`${d}d`);
  if (h) parts.push(`${h}h`);
  if (m) parts.push(`${m}m`);
  parts.push(`${s}s`);
  return parts.join(' ');
}

// ---------- Base de datos de usuarios (JSON) ----------
function readDB() {
  try {
    if (!fs.existsSync(USERS_PATH)) {
      fs.writeFileSync(USERS_PATH, JSON.stringify({ premium: [], registered: [] }, null, 2));
    }
    const data = JSON.parse(fs.readFileSync(USERS_PATH, 'utf8'));
    data.premium = Array.isArray(data.premium) ? data.premium : [];
    data.registered = Array.isArray(data.registered) ? data.registered : [];
    return data;
  } catch (err) {
    console.error('Error leyendo users.json:', err);
    return { premium: [], registered: [] };
  }
}

function writeDB(data) {
  try {
    fs.writeFileSync(USERS_PATH, JSON.stringify(data, null, 2));
  } catch (err) {
    console.error('Error escribiendo users.json:', err);
  }
}

function getUser(number) {
  const n = formatNumber(number);
  const db = readDB();
  return {
    number: n,
    premium: db.premium.includes(n),
    registered: db.registered.includes(n),
  };
}

function addPremium(number) {
  const n = formatNumber(number);
  const db = readDB();
  if (!db.premium.includes(n)) db.premium.push(n);
  writeDB(db);
}

function removePremium(number) {
  const n = formatNumber(number);
  const db = readDB();
  db.premium = db.premium.filter((x) => x !== n);
  writeDB(db);
}

function registerUser(number) {
  const n = formatNumber(number);
  const db = readDB();
  if (!db.registered.includes(n)) db.registered.push(n);
  writeDB(db);
}

module.exports = {
  jidToNumber,
  formatNumber,
  numberToJid,
  isOwnerNumber,
  runtime,
  readDB,
  writeDB,
  getUser,
  addPremium,
  removePremium,
  registerUser,
};
