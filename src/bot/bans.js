const db = require('../database/db');
const { numberToJid, jidToNumber, isOwnerNumber, canon } = require('../utils/helpers');
const { getMeta, invalidate, findParticipant, isAdminOf, participantNumbers } = require('../utils/groups');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = (min, max) => Math.floor(min + Math.random() * (max - min + 1));

const MAX_TIMER = 6 * 60 * 60 * 1000; // setTimeout no aguanta días: se re-chequea cada 6 h
const armed = new Set();

function currentSock(fallback) {
  try {
    return require('./connection').getSocket() || fallback;
  } catch {
    return fallback;
  }
}

// ---------- Almacenes (MongoDB) ----------
function groupBans(groupJid) {
  const all = db.get('bans', {});
  if (!all[groupJid]) all[groupJid] = {};
  return all[groupJid];
}

function groupWarns(groupJid) {
  const all = db.get('warns', {});
  if (!all[groupJid]) all[groupJid] = {};
  return all[groupJid];
}

function botNumbers(sock) {
  return [sock.user && sock.user.id, sock.user && sock.user.lid].filter(Boolean).map(jidToNumber);
}

// ---------- Duraciones: 30m, 2h, 1d ----------
function parseDuration(token) {
  const m = String(token || '')
    .trim()
    .toLowerCase()
    .match(/^(\d+)\s*(m|min|mins|h|hr|hrs|d|dia|dias|día|días)$/);
  if (!m) return null;
  const n = parseInt(m[1], 10);
  const u = m[2];
  const unit = u.startsWith('m') ? 60000 : u.startsWith('h') ? 3600000 : 86400000;
  return n * unit;
}

function formatDuration(ms) {
  const mins = Math.round(ms / 60000);
  if (mins < 60) return `${mins} minuto${mins === 1 ? '' : 's'}`;
  const h = ms / 3600000;
  if (h < 24) {
    const v = Math.round(h * 10) / 10;
    return `${v} hora${v === 1 ? '' : 's'}`;
  }
  const d = Math.round((ms / 86400000) * 10) / 10;
  return `${d} día${d === 1 ? '' : 's'}`;
}

// ---------- Protecciones ----------
function assertCanPunish(sock, meta, number) {
  if (isOwnerNumber(number)) throw new Error('No puedo hacerle eso a un owner.');
  if (botNumbers(sock).includes(String(number))) throw new Error('No puedo hacerlo conmigo mismo.');
  if (isAdminOf(meta, [numberToJid(number)])) {
    throw new Error('Esa persona es admin del grupo. Quítale el admin primero.');
  }
}

// ---------- Expulsar ----------
async function kickUser(sock, groupJid, number) {
  const meta = await getMeta(sock, groupJid, true);
  assertCanPunish(sock, meta, number);

  const participant = findParticipant(meta, number);
  if (!participant) throw new Error('Esa persona no está en el grupo.');

  await sock.groupParticipantsUpdate(groupJid, [participant.id], 'remove');
  invalidate(groupJid);
}

// ---------- Banear (permanente o temporal) ----------
async function banUser(sock, groupJid, number, { durationMs = null, by = '', reason = '' } = {}) {
  const meta = await getMeta(sock, groupJid, true);
  assertCanPunish(sock, meta, number);

  const participant = findParticipant(meta, number);

  // Se registra antes de expulsar, para que quede guardado aunque algo falle después
  const entry = {
    until: durationMs ? Date.now() + durationMs : null,
    by,
    reason,
    date: new Date().toISOString(),
  };
  groupBans(groupJid)[number] = entry;
  db.save('bans');

  if (participant) {
    await sock.groupParticipantsUpdate(groupJid, [participant.id], 'remove');
    invalidate(groupJid);
  }

  if (entry.until) arm(sock, groupJid, number);

  return { entry, wasInGroup: Boolean(participant) };
}


// ---------- Volver a agregar cuando termina el ban temporal ----------
async function reAdd(sock, groupJid, number) {
  const bans = groupBans(groupJid);
    delete bans[keyIn(bans, number)]; // se borra antes para que el evento de "entró" no lo vuelva a expulsar
  db.save('bans');

  const jid = numberToJid(canon(number));
  let status = 'error';

  try {
    const res = await sock.groupParticipantsUpdate(groupJid, [jid], 'add');
    status = res && res[0] ? String(res[0].status) : 'error';
  } catch (err) {
    console.error(`[BAN] No pude re-agregar a ${number}:`, err.message);
  }

  invalidate(groupJid);

  let text;
  if (status === '200' || status === '409') {
    text = `✅ @${number} cumplió su ban temporal y fue agregado de nuevo al grupo.`;
  } else if (status === '403') {
    text = `⏰ @${number} cumplió su ban temporal, pero no pude agregarlo porque tiene la privacidad de grupos activada. Tendrá que entrar con el link.`;
  } else {
    text = `⏰ @${number} cumplió su ban temporal, pero no pude agregarlo (verifica que sigo siendo admin). Tendrá que entrar con el link.`;
  }

  await sock.sendMessage(groupJid, { text, mentions: [jid] }).catch(() => {});
}

// Programa la re-agregada (sobrevive a reinicios porque el ban está en MongoDB)
function arm(sock, groupJid, number, minDelay = 0) {
  const key = `${groupJid}:${number}`;
  if (armed.has(key)) return;
  armed.add(key);

  const tick = async () => {
    const entry = groupBans(groupJid)[number];
    if (!entry || !entry.until) {
      armed.delete(key);
      return;
    }

    const remaining = entry.until - Date.now();
    if (remaining > 0) {
      setTimeout(tick, Math.min(remaining, MAX_TIMER));
      return;
    }

    armed.delete(key);
    try {
      await reAdd(currentSock(sock), groupJid, number);
    } catch (err) {
      console.error('[BAN] Error al re-agregar:', err.message);
    }
  };

  const entry = groupBans(groupJid)[number];
  const first = Math.max(entry && entry.until ? entry.until - Date.now() : 0, minDelay);
  setTimeout(tick, Math.min(first, MAX_TIMER));
}

// Al conectar: retoma los bans temporales pendientes
async function resumeBans(sock) {
  const all = db.get('bans', {});
  for (const [groupJid, users] of Object.entries(all)) {
    for (const [number, entry] of Object.entries(users || {})) {
      if (entry && entry.until) arm(sock, groupJid, number, rand(4000, 9000));
    }
  }
}

// Si entra alguien baneado, se vuelve a expulsar. Devuelve los IDs expulsados.
async function enforceOnJoin(sock, groupJid, participants) {
  const bans = groupBans(groupJid);
  const kicked = [];
  if (!Object.keys(bans).length) return kicked;

  for (const p of participants || []) {
    const raw = typeof p === 'string' ? p : p.id || p.jid;
    if (!raw) continue;

    const numbers = typeof p === 'string' ? [jidToNumber(p)] : participantNumbers(p);
    if (!numbers.some((n) => bans[n])) continue;

    await sleep(rand(1500, 3000));
    try {
      await sock.groupParticipantsUpdate(groupJid, [raw], 'remove');
      kicked.push(raw);
      await sock
        .sendMessage(groupJid, { text: `🚫 @${jidToNumber(raw)} está baneado de este grupo.`, mentions: [raw] })
        .catch(() => {});
    } catch (err) {
      console.error('[BAN] No pude expulsar a un baneado que volvió a entrar:', err.message);
    }
  }
  return kicked;
}

// ---------- Advertencias ----------
function unbanUser(groupJid, number) {
  const bans = groupBans(groupJid);
  const key = keyIn(bans, number);
  const existed = Boolean(bans[key]);
  delete bans[key];
  db.save('bans');
  return existed;
}

function isBanned(groupJid, number) {
  const bans = groupBans(groupJid);
  bans[keyIn(bans, number)] = entry;
  return Boolean(bans[keyIn(bans, number)]);
}

function getWarns(groupJid, number) {
  const w = groupWarns(groupJid);
  const e = w[keyIn(w, number)];
  return e ? e.count : 0;
}

function addWarn(groupJid, number, by, reason) {
  const w = groupWarns(groupJid);
  const key = keyIn(w, number);
  const e = w[key] || { count: 0, history: [] };
  e.count += 1;
  e.history.push({ date: new Date().toISOString(), by, reason });
  if (e.history.length > 20) e.history = e.history.slice(-20);
  w[key] = e;
  db.save('warns');
  return e.count;
}

function removeWarn(groupJid, number, all = false) {
  const w = groupWarns(groupJid);
  const key = keyIn(w, number);
  const e = w[key];
  if (!e || !e.count) return 0;
  e.count = all ? 0 : e.count - 1;
  if (e.count <= 0) delete w[key];
  db.save('warns');
  return e.count > 0 ? e.count : 0;
}

function clearWarns(groupJid, number) {
  const w = groupWarns(groupJid);
  delete w[keyIn(w, number)];
  db.save('warns');
}

module.exports = {
  parseDuration,
  formatDuration,
  assertCanPunish,
  kickUser,
  banUser,
  unbanUser,
  isBanned,
  resumeBans,
  enforceOnJoin,
  getWarns,
  addWarn,
  removeWarn,
  clearWarns,
};
