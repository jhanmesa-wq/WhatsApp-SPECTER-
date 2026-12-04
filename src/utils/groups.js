const { jidToNumber } = require('./helpers');

const TTL = 60 * 1000;
const cache = new Map();
function findParticipant(meta, number) {
  const n = String(number);
  return (meta.participants || []).find((p) => participantNumbers(p).includes(n)) || null;
}
// Metadatos del grupo con caché de 60 s (pedirlos a cada mensaje es muy sospechoso para WhatsApp)
async function getMeta(sock, jid, force = false) {
  const c = cache.get(jid);
  if (!force && c && Date.now() - c.time < TTL) return c.meta;
  const meta = await sock.groupMetadata(jid);
  cache.set(jid, { time: Date.now(), meta });
  return meta;
}

function invalidate(jid) {
  cache.delete(jid);
}

// Todos los identificadores de un participante (número normal y LID)
function participantNumbers(p) {
  return [p.id, p.phoneNumber, p.lid, p.jid].filter(Boolean).map(jidToNumber).filter(Boolean);
}

function isAdminOf(meta, jids) {
  const targets = (Array.isArray(jids) ? jids : [jids]).filter(Boolean).map(jidToNumber);
  if (!targets.length) return false;
  return (meta.participants || []).some(
    (p) => p.admin && participantNumbers(p).some((n) => targets.includes(n))
  );
}

function isBotAdmin(meta, sock) {
  return isAdminOf(meta, [sock.user && sock.user.id, sock.user && sock.user.lid]);
}
module.exports = { getMeta, invalidate, isAdminOf, isBotAdmin, participantNumbers, findParticipant };
