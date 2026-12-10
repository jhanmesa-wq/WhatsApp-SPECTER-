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
// ---------- Equivalencias LID -> número real (se guardan en la base de datos) ----------
function lidStore() {
  return db.get('lids', {});
}

// Número "canónico": si es un LID conocido devuelve su número real; si no, el mismo
function canon(n) {
  const x = formatNumber(n);
  return lidStore()[x] || x;
}

// Cuando se aprende quién es un LID, se juntan sus datos (registro, premium, owner y dinero)
function migrateIdentity(lid, pn) {
  try {
    const u = usersData();
    if (u.registered[lid]) {
      if (!u.registered[pn]) u.registered[pn] = u.registered[lid];
      delete u.registered[lid];
    }
    if (u.premium.includes(lid)) {
      u.premium = u.premium.filter((x) => x !== lid);
      if (!u.premium.includes(pn)) u.premium.push(pn);
    }
    db.save('users');

    const owners = ownersData();
    if (owners.includes(lid)) db.set('owners', [...new Set(owners.map((x) => (x === lid ? pn : x)))]);

    require('./economy').mergeAccount(lid, pn);
  } catch (err) {
    console.error('[LID] No pude unir los datos:', err.message);
  }
}

function learnLid(lid, pn) {
  const l = jidToNumber(lid);
  const p = jidToNumber(pn);
  if (!l || !p || l === p) return;
  const store = lidStore();
  if (store[l] === p) return;
  store[l] = p;
  db.save('lids');
  migrateIdentity(l, p);
}

function resolveLid(lidOrNumber) {
  return lidStore()[jidToNumber(lidOrNumber)] || null;
}
// ---------- Owners ----------
function isPrimaryOwner(number) {
  return config.owner.map(canon).includes(canon(number));
}

function isOwnerNumber(number) {
  const n = formatNumber(number);
  if (!n) return false;
  const all = [...config.owner, ...(config.ownerLids || []), ...ownersData()].map(canon);
  return all.includes(canon(n));
}

function addOwner(number) {
  const n = canon(number);
  const list = ownersData();
  if (!list.map(canon).includes(n)) list.push(n);
  db.set('owners', list);
}

function removeOwner(number) {
  const c = canon(number);
  db.set('owners', ownersData().filter((x) => canon(x) !== c));
}
// ---------- Usuarios (premium y registrados) ----------
function getUser(number) {
  const n = formatNumber(number);
  const c = canon(n);
  const d = usersData();
  const reg = d.registered[n] || d.registered[c];
  return {
    number: n,
    premium: d.premium.map(canon).includes(c),
    registered: Boolean(reg),
    name: reg ? reg.name : '',
    age: reg ? reg.age : 0,
    registeredAt: reg ? reg.date : null,
  };
}

function addPremium(number) {
  const c = canon(number);
  const d = usersData();
  if (!d.premium.map(canon).includes(c)) d.premium.push(c);
  db.save('users');
}

function removePremium(number) {
  const c = canon(number);
  const d = usersData();
  d.premium = d.premium.filter((x) => canon(x) !== c);
  db.save('users');
}

function registerUser(number, name, age) {
  const n = canon(number);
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
  canon,
  migrateIdentity,
  addPremium,
  removePremium,
  registerUser,
  getGroup,
  setGroup,
};
