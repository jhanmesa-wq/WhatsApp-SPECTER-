const config = require('../config');
const db = require('../database/db');

// ---------- Números ----------
function jidToNumber(jid = '') {
  return String(jid).split('@')[0].split(':')[0].replace(/\D/g, '');
}
function lidStore() {
  return db.get('lids', {});
}

function learnLid(lid, pn) {
  const l = jidToNumber(lid);
  const p = jidToNumber(pn);
  if (!l || !p || l === p) return;
  const store = lidStore();
  if (store[l] !== p) {
    store[l] = p;
    db.save('lids');
  }
}

function resolveLid(lidOrNumber) {
  return lidStore()[jidToNumber(lidOrNumber)] || null;
}
function formatNumber(number) {
  return String(number || '').replace(/\D/g, '');
}

function numberToJid(number) {
  return `${formatNumber(number)}@s.whatsapp.net`;
}

// ---------- Owners (los del .env + los de la base de datos) ----------
function ownersData() {
  const list = db.get('owners', []);
  return Array.isArray(list) ? list : [];
}

function isPrimaryOwner(number) {
  return config.owner.includes(formatNumber(number));
}

function isOwnerNumber(number) {
  const n = formatNumber(number);
  if (!n) return false;

  const real = lidStore()[n] || n;
  const owners = ownersData();

  // Evitar errores cuando ownerLids no está configurado
  const ownerLids = Array.isArray(config.ownerLids)
    ? config.ownerLids
    : [];

  return (
    config.owner.includes(real) ||
    config.owner.includes(n) ||
    ownerLids.includes(n) ||
    owners.includes(real) ||
    owners.includes(n)
  );
}
function listOwners() {
  return [...new Set([...config.owner, ...ownersData()])];
}

function addOwner(number) {
  const n = formatNumber(number);
  const list = ownersData();
  if (!list.includes(n)) list.push(n);
  db.set('owners', list);
}

function removeOwner(number) {
  const n = formatNumber(number);
  db.set('owners', ownersData().filter((x) => x !== n));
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

// ---------- Usuarios (premium y registrados) ----------
function usersData() {
  const d = db.get('users', { premium: [], registered: {} });
  if (!Array.isArray(d.premium)) d.premium = [];

  // Migra el formato viejo (arreglo) al nuevo (objeto con datos)
  if (Array.isArray(d.registered)) {
    const obj = {};
    for (const n of d.registered) obj[n] = { name: '', age: 0, date: null };
    d.registered = obj;
  } else if (!d.registered || typeof d.registered !== 'object') {
    d.registered = {};
  }
  return d;
}

function getUser(number) {
  const n = formatNumber(number);
  const d = usersData();
  const reg = d.registered[n];
  return {
    number: n,
    premium: d.premium.includes(n),
    registered: Boolean(reg),
    name: reg ? reg.name : '',
    age: reg ? reg.age : 0,
    registeredAt: reg ? reg.date : null,
  };
}

function addPremium(number) {
  const n = formatNumber(number);
  const d = usersData();
  if (!d.premium.includes(n)) d.premium.push(n);
  db.save('users');
}

function removePremium(number) {
  const n = formatNumber(number);
  const d = usersData();
  d.premium = d.premium.filter((x) => x !== n);
  db.save('users');
}

function registerUser(number, name, age) {
  const n = formatNumber(number);
  const d = usersData();
  const existed = Boolean(d.registered[n]);
  d.registered[n] = {
    name,
    age,
    date: (d.registered[n] && d.registered[n].date) || new Date().toISOString(),
  };
  db.save('users');
  return { existed, total: Object.keys(d.registered).length };
}

// ---------- Ajustes por grupo ----------
function getGroup(jid) {
  const all = db.get('groups', {});
  return { welcome: false, antilink: false, antispam: false, ...(all[jid] || {}) };
}

function setGroup(jid, patch) {
  const all = db.get('groups', {});
  all[jid] = { ...getGroup(jid), ...patch };
  db.save('groups');
  return all[jid];
}

module.exports = {
  jidToNumber,
  formatNumber,
  numberToJid,
  isPrimaryOwner,
  isOwnerNumber,
  learnLid,
  resolveLid,
  listOwners,
  addOwner,
  removeOwner,
  runtime,
  getUser,
  addPremium,
  removePremium,
  registerUser,
  getGroup,
  setGroup,
};
