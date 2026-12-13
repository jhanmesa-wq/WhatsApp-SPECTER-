// Funciones de grupo compartidas por el bot principal y los sub-bots:
// moderación, anti-estado, expulsar con reacción, bienvenida, anti-llamada, etc.
// Si el bot principal y un sub-bot están en el mismo grupo, SOLO uno actúa (el admin con número menor).
const config = require('../config');
const db = require('../database/db');
const { getGroup, isOwnerNumber, jidToNumber } = require('../utils/helpers');
const { getRawSender, getSenderJid, ensureSenderKnown } = require('../utils/message');
const { getMeta, invalidate, isAdminOf, isBotAdmin, participantNumbers } = require('../utils/groups');
const { moderate } = require('./moderation');
const { trackActivity } = require('./activity');
const { handleReaction } = require('./reactkick');
const { handleParticipants } = require('./events');

let checkNsfw = async () => {};
try {
  checkNsfw = require('./nsfw').checkNsfw;
} catch (e) {
  console.error('[ANTIXXX] No se pudo cargar nsfw.js:', e.message);
}

const numOf = (s) => jidToNumber(s && s.user && s.user.id);

// ---------- Todos los sockets conectados (principal + sub-bots) ----------
function allSockets() {
  const out = [];
  try {
    const m = require('./connection').getSocket();
    if (m && m.user) out.push(m);
  } catch {}
  try {
    out.push(...require('./subbots').getSubSockets());
  } catch {}
  return out;
}

function inGroup(meta, s) {
  const mine = [s.user && s.user.id, s.user && s.user.lid].filter(Boolean).map(jidToNumber);
  return (meta.participants || []).some((p) => participantNumbers(p).some((n) => mine.includes(n)));
}

async function primaryFor(groupJid, hint) {
  const socks = allSockets();
  if (socks.length < 2) return hint || socks[0] || null;

  let meta = null;
  for (const s of hint ? [hint, ...socks] : socks) {
    try {
      meta = await getMeta(s, groupJid);
      break;
    } catch {}
  }
  if (!meta) return hint || null;

  const members = socks.filter((s) => inGroup(meta, s));
  if (!members.length) return hint || null;
  const admins = members.filter((s) => isBotAdmin(meta, s));
  const pool = (admins.length ? admins : members).sort((a, b) => numOf(a).localeCompare(numOf(b)));
  return pool[0];
}

// ¿Este bot es el que debe actuar en este grupo?
async function shouldHandle(sock, groupJid) {
  const p = await primaryFor(groupJid, sock);
  return !p || p === sock;
}

// Socket que debe usarse para tareas programadas (reabrir grupo, re-agregar, maletín...)
async function socketFor(groupJid, preferred) {
  const socks = allSockets();
  if (socks.length < 2) return socks[0] || preferred || null;
  return (await primaryFor(groupJid, null)) || preferred || socks[0];
}

// ---------- Anti-llamada (por bot) ----------
function callStore() {
  return db.get('antillamada', {});
}
function isCallBlocked(botNumber) {
  return Boolean(callStore()[String(botNumber)]);
}
function setCallBlocked(botNumber, on) {
  const s = callStore();
  if (on) s[String(botNumber)] = true;
  else delete s[String(botNumber)];
  db.save('antillamada');
}

const callNotified = new Map();

async function onCalls(sock, calls) {
  const botNum = numOf(sock);
  if (!botNum || !isCallBlocked(botNum)) return;

  for (const c of calls || []) {
    if (!c || c.status !== 'offer') continue;
    try {
      await sock.rejectCall(c.id, c.from);
    } catch (err) {
      console.error('[ANTILLAMADA] No pude rechazar la llamada:', err.message);
    }
    const last = callNotified.get(c.from) || 0;
    if (config.antiCall.notify && Date.now() - last > 5 * 60 * 1000) {
      callNotified.set(c.from, Date.now());
      sock.sendMessage(c.from, { text: '📵 Las llamadas están desactivadas en este número. Escribe un mensaje.' }).catch(() => {});
    }
  }
}

// ---------- Anti-estado (estados de grupo) ----------
const STATUS_KEYS = ['groupStatusMessageV2', 'groupStatusMessage', 'groupStatusMentionMessage', 'statusMentionMessage'];

function isGroupStatus(message) {
  let m = message;
  for (let i = 0; i < 5 && m; i++) {
    if (STATUS_KEYS.some((k) => m[k])) return true;
    m =
      (m.ephemeralMessage && m.ephemeralMessage.message) ||
      (m.viewOnceMessage && m.viewOnceMessage.message) ||
      (m.viewOnceMessageV2 && m.viewOnceMessageV2.message) ||
      (m.documentWithCaptionMessage && m.documentWithCaptionMessage.message) ||
      (m.deviceSentMessage && m.deviceSentMessage.message) ||
      (m.editedMessage && m.editedMessage.message) ||
      null;
  }
  return false;
}

const estadoWarned = new Map();

async function antiEstado(sock, msg, from) {
  if (msg.key.fromMe || !isGroupStatus(msg.message)) return;

  const ts = Number(msg.messageTimestamp) || 0;
  if (ts && Math.floor(Date.now() / 1000) - ts > 30) return;

  await ensureSenderKnown(sock, msg);
  const senderJid = getSenderJid(sock, msg);
  const rawSender = getRawSender(sock, msg);
  if (isOwnerNumber(jidToNumber(senderJid))) return;

  let meta;
  try {
    meta = await getMeta(sock, from);
  } catch {
    return;
  }
  if (!isBotAdmin(meta, sock)) return;
  if (isAdminOf(meta, [rawSender, senderJid])) return;

  await sock.sendMessage(from, { delete: msg.key }).catch((e) => console.error('[ANTIESTADO] No pude borrar:', e.message));

  const key = `${from}:${jidToNumber(rawSender)}`;
  if (Date.now() - (estadoWarned.get(key) || 0) > 20 * 1000) {
    estadoWarned.set(key, Date.now());
    await sock
      .sendMessage(from, {
        text: `🚫 *ANTIESTADO*\n\n@${jidToNumber(rawSender)}, aquí no se permiten estados del grupo. Eliminé tu mensaje.`,
        mentions: [rawSender],
      })
      .catch(() => {});
  }
}

// ---------- Punto de entrada: cada mensaje de grupo ----------
async function onMessage(sock, msg) {
  if (!msg || !msg.message || !msg.key) return;
  const from = msg.key.remoteJid;
  if (!from || !from.endsWith('@g.us')) return;

  // El registro de actividad es igual para todos los bots (si se duplica no pasa nada)
  try {
    trackActivity(sock, msg);
  } catch {}

  const s = getGroup(from);
  if (!(s.antilink || s.antispam || s.antinsfw || s.antiestado || s.reactkick)) return;

  if (!(await shouldHandle(sock, from))) return;

  const run = (name, fn) => fn().catch((e) => console.error(`Error en ${name}:`, e.message));
  const jobs = [];
  if (s.antilink || s.antispam) jobs.push(run('moderación', () => moderate(sock, msg)));
  if (s.antinsfw) jobs.push(run('antixxx', () => checkNsfw(sock, msg)));
  if (s.antiestado) jobs.push(run('antiestado', () => antiEstado(sock, msg, from)));
  if (s.reactkick) jobs.push(run('reactkick', () => handleReaction(sock, msg)));
  await Promise.all(jobs);
}

// ---------- Eventos de participantes ----------
async function onParticipants(sock, update) {
  if (!update || !update.id) return;
  invalidate(update.id);
  if (!(await shouldHandle(sock, update.id))) return;
  await handleParticipants(sock, update);
}

// Se llama una vez por cada socket nuevo (principal o sub-bot)
function bindSocket(sock) {
  sock.ev.on('group-participants.update', (u) =>
    onParticipants(sock, u).catch((e) => console.error('Error en bienvenida/despedida:', e.message))
  );
  sock.ev.on('groups.update', (updates) => {
    for (const u of updates || []) if (u && u.id) invalidate(u.id);
  });
  sock.ev.on('call', (calls) => onCalls(sock, calls).catch((e) => console.error('Error en antillamada:', e.message)));
}

module.exports = {
  bindSocket,
  onMessage,
  allSockets,
  shouldHandle,
  socketFor,
  isCallBlocked,
  setCallBlocked,
}; 
