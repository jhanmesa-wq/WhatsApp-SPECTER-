const { jidToNumber, learnLid } = require('./helpers');

const TTL = 60 * 1000;
const cache = new Map();
function findParticipant(meta, number) {
  const n = String(number);
  return (meta.participants || []).find((p) => participantNumbers(p).includes(n)) || null;
}

// Cada vez que se leen los datos de un grupo, se aprenden los números reales de los LID
function learnParticipants(meta) {
  for (const p of meta.participants || []) {
    const lids = [p.id, p.lid].filter((x) => x && String(x).endsWith('@lid'));
    const pns = [p.phoneNumber, p.jid, p.id].filter((x) => x && String(x).endsWith('@s.whatsapp.net'));
    if (lids.length && pns.length) {
      for (const l of lids) learnLid(l, pns[0]);
    }
  }
}

// Metadatos del grupo con caché de 60 s
async function getMeta(sock, jid, force = false) {
  const c = cache.get(jid);
  if (!force && c && Date.now() - c.time < TTL) return c.meta;
  const meta = await sock.groupMetadata(jid);
  cache.set(jid, { time: Date.now(), meta });
  learnParticipants(meta);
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
