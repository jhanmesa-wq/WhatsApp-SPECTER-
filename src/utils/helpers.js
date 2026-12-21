
const config = require('../config');
const db = require('../database/db');

// ======================================================
// NÚMEROS Y JID
// ======================================================

function formatNumber(number) {
  return String(number || '').replace(/\D/g, '');
}

function jidToNumber(jid = '') {
  return String(jid)
    .split('@')[0]
    .split(':')[0]
    .replace(/\D/g, '');
}

function numberToJid(number) {
  const n = formatNumber(number);
  return n ? `${n}@s.whatsapp.net` : '';
}

// ======================================================
// EQUIVALENCIAS LID -> NÚMERO REAL
// ======================================================

function lidStore() {
  const data = db.get('lids', {});
  return data && typeof data === 'object' && !Array.isArray(data)
    ? data
    : {};
}

function canon(number) {
  const n = formatNumber(number);
  if (!n) return '';

  const lids = lidStore();
  return formatNumber(lids[n] || n);
}

function resolveLid(lidOrNumber) {
  const n = formatNumber(lidOrNumber);
  if (!n) return null;

  const real = lidStore()[n];
  return real ? formatNumber(real) : null;
}

// ======================================================
// DATOS DE USUARIOS
// ======================================================

function usersData() {
  let data = db.get('users', {
    premium: [],
    registered: {},
  });

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    data = {
      premium: [],
      registered: {},
    };
  }

  if (!Array.isArray(data.premium)) {
    data.premium = [];
  }

  // Compatibilidad con la versión antigua,
  // donde registered podía ser un arreglo.
  if (Array.isArray(data.registered)) {
    const registered = {};

    for (const number of data.registered) {
      const n = formatNumber(number);
      if (!n) continue;

      registered[n] = {
        name: '',
        age: 0,
        date: null,
      };
    }

    data.registered = registered;
  } else if (
    !data.registered ||
    typeof data.registered !== 'object'
  ) {
    data.registered = {};
  }

  return data;
}

// ======================================================
// MIGRACIÓN DE IDENTIDAD LID
// ======================================================

function migrateIdentity(lid, phoneNumber) {
  const oldNumber = formatNumber(lid);
  const newNumber = formatNumber(phoneNumber);

  if (!oldNumber || !newNumber || oldNumber === newNumber) {
    return;
  }

  try {
    const data = usersData();

    // Migrar registro.
    if (data.registered[oldNumber]) {
      if (!data.registered[newNumber]) {
        data.registered[newNumber] = data.registered[oldNumber];
      }

      delete data.registered[oldNumber];
    }

    // Migrar premium.
    const wasPremium = data.premium.some(
      number => formatNumber(number) === oldNumber
    );

    data.premium = data.premium.filter(
      number => formatNumber(number) !== oldNumber
    );

    if (wasPremium && !data.premium.includes(newNumber)) {
      data.premium.push(newNumber);
    }

    db.save('users');

    // Migrar owner adicional.
    const owners = ownersData();

    if (owners.some(number => formatNumber(number) === oldNumber)) {
      const updatedOwners = owners
        .map(number =>
          formatNumber(number) === oldNumber
            ? newNumber
            : formatNumber(number)
        )
        .filter(Boolean);

      db.set('owners', [...new Set(updatedOwners)]);
    }

    // Migrar cuenta de economía si existe el módulo.
    try {
      const economy = require('./economy');

      if (typeof economy.mergeAccount === 'function') {
        economy.mergeAccount(oldNumber, newNumber);
      }
    } catch (error) {
      console.error(
        '[LID] No se pudo migrar economía:',
        error.message
      );
    }

  } catch (error) {
    console.error(
      '[LID] Error migrando identidad:',
      error.message
    );
  }
}

function learnLid(lid, phoneNumber) {
  const lidNumber = jidToNumber(lid);
  const realNumber = jidToNumber(phoneNumber);

  if (
    !lidNumber ||
    !realNumber ||
    lidNumber === realNumber
  ) {
    return;
  }

  const lids = lidStore();

  if (formatNumber(lids[lidNumber]) === realNumber) {
    return;
  }

  lids[lidNumber] = realNumber;
  db.save('lids');

  migrateIdentity(lidNumber, realNumber);
}

// ======================================================
// OWNERS
// ======================================================

function ownersData() {
  const list = db.get('owners', []);
  return Array.isArray(list) ? list : [];
}

function isPrimaryOwner(number) {
  const n = canon(number);

  if (!n) return false;

  return (config.owner || []).some(
    owner => canon(owner) === n
  );
}

function isOwnerNumber(number) {
  const n = canon(number);
  if (!n) return false;

  const all = [
    ...(config.owner || []),
    ...(config.ownerLids || []),
    ...ownersData(),
  ];

  return all.some(owner => canon(owner) === n);
}

function addOwner(number) {
  const n = canon(number);
  if (!n) return false;

  const owners = ownersData();

  if (!owners.some(owner => canon(owner) === n)) {
    owners.push(n);
    db.set('owners', owners);
  }

  return true;
}

function removeOwner(number) {
  const n = canon(number);
  if (!n) return false;

  const owners = ownersData().filter(
    owner => canon(owner) !== n
  );

  db.set('owners', owners);
  return true;
}

// ======================================================
// PREMIUM Y REGISTRO
// ======================================================

function getUser(number) {
  const original = formatNumber(number);
  const canonical = canon(original);

  const data = usersData();

  const premium = data.premium.some(
    item => canon(item) === canonical
  );

  const registration =
    data.registered[original] ||
    data.registered[canonical] ||
    null;

  return {
    number: original,
    premium,
    registered: Boolean(registration),
    name: registration ? registration.name || '' : '',
    age: registration ? registration.age || 0 : 0,
    registeredAt: registration
      ? registration.date || null
      : null,
  };
}

function addPremium(number) {
  const n = canon(number);
  if (!n) return false;

  const data = usersData();

  if (!data.premium.some(item => canon(item) === n)) {
    data.premium.push(n);
    db.save('users');
  }

  return true;
}

function removePremium(number) {
  const n = canon(number);
  if (!n) return false;

  const data = usersData();

  data.premium = data.premium.filter(
    item => canon(item) !== n
  );

  db.save('users');
  return true;
}

function registerUser(number, name, age) {
  const n = canon(number);
  if (!n) {
    return {
      existed: false,
      total: Object.keys(usersData().registered).length,
    };
  }

  const data = usersData();
  const existed = Boolean(data.registered[n]);

  data.registered[n] = {
    name: String(name || ''),
    age: Number(age) || 0,
    date:
      (data.registered[n] && data.registered[n].date) ||
      new Date().toISOString(),
  };

  db.save('users');

  return {
    existed,
    total: Object.keys(data.registered).length,
  };
}

// ======================================================
// TIEMPO
// ======================================================

function runtime(seconds) {
  seconds = Math.max(0, Math.floor(Number(seconds) || 0));

  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;

  const parts = [];

  if (days) parts.push(`${days}d`);
  if (hours) parts.push(`${hours}h`);
  if (minutes) parts.push(`${minutes}m`);

  parts.push(`${secs}s`);

  return parts.join(' ');
}

// ======================================================
// CONFIGURACIÓN POR GRUPO
// ======================================================

function getGroup(jid) {
  const all = db.get('groups', {});

  return {
    welcome: false,
    antilink: false,
    antispam: false,
    ...(all[jid] || {}),
  };
}

function setGroup(jid, patch) {
  if (!jid || !patch || typeof patch !== 'object') {
    return getGroup(jid);
  }

  const all = db.get('groups', {});

  all[jid] = {
    ...getGroup(jid),
    ...patch,
  };

  db.save('groups');

  return all[jid];
}

// ======================================================
// EXPORTACIONES
// ======================================================

module.exports = {
  jidToNumber,
  formatNumber,
  numberToJid,

  isPrimaryOwner,
  isOwnerNumber,
  addOwner,
  removeOwner,

  learnLid,
  resolveLid,
  canon,
  migrateIdentity,

  getUser,
  addPremium,
  removePremium,
  registerUser,

  runtime,

  getGroup,
  setGroup,
};
