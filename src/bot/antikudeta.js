const config = require('../config');
const { getGroup, isOwnerNumber, jidToNumber } = require('../utils/helpers');
const {
  getMeta,
  invalidate,
  isBotAdmin,
  findParticipant,
  participantNumbers,
} = require('../utils/groups');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = (min, max) => Math.floor(min + Math.random() * (max - min + 1));

const tracker = new Map(); // grupo -> marcas de tiempo de acciones hostiles

function idOf(p) {
  return typeof p === 'string' ? p : p && (p.id || p.jid);
}

function numbersOf(p) {
  return typeof p === 'string' ? [jidToNumber(p)] : participantNumbers(p);
}

async function antiKudeta(sock, update) {
  const groupJid = update && update.id;
  if (!groupJid || !groupJid.endsWith('@g.us')) return;

  const action = update.action;
  if (action !== 'remove' && action !== 'demote') return;

  // Quien hizo la acción (versiones nuevas pueden traer el número real aparte)
  const authorRaw = update.authorPn || update.author;
  if (!authorRaw) return;

  // Solo en grupos donde el owner lo activó
  if (!getGroup(groupJid).antikudeta) return;

  const authorNum = jidToNumber(authorRaw);

  // Las acciones del propio bot (.kick, .ban, antilink, .kickall...) nunca se castigan
  const botNums = [sock.user && sock.user.id, sock.user && sock.user.lid].filter(Boolean).map(jidToNumber);
  if (botNums.includes(authorNum)) return;

  const victimsRaw = update.participants || [];
  const victimIds = victimsRaw.map(idOf).filter(Boolean);
  const victimNumbers = victimsRaw.flatMap(numbersOf);

  // Si la persona se salió sola, no hay nada que castigar ni que revertir
  if (victimNumbers.includes(authorNum)) return;

  let meta;
  try {
    meta = await getMeta(sock, groupJid, true);
  } catch {
    return;
  }

  if (!isBotAdmin(meta, sock)) return;

  const authorP = findParticipant(meta, authorNum);
  const authorNumbers = authorP ? participantNumbers(authorP) : [authorNum];

  // Intocables: owners del bot y el creador del grupo
  if (authorNumbers.some((n) => isOwnerNumber(n))) return;
  if (authorP && authorP.admin === 'superadmin') return;

  // Registro de acciones recientes
  const now = Date.now();
  const events = (tracker.get(groupJid) || []).filter((t) => now - t < config.antiKudeta.windowMs);
  events.push(now);
  tracker.set(groupJid, events);

  await sleep(rand(800, 1800));

  // 1) Expulsar a quien hizo la acción
  const authorId = authorP ? authorP.id : authorRaw;
  try {
    await sock.groupParticipantsUpdate(groupJid, [authorId], 'remove');
  } catch (err) {
    console.error('[ANTIKUDETA] No pude expulsar al autor:', err.message);
  }

  // 2) Si expulsó gente, se vuelve a agregar
  if (action === 'remove' && victimIds.length) {
    await sleep(rand(1500, 3000));
    try {
      await sock.groupParticipantsUpdate(groupJid, victimIds, 'add');
    } catch (err) {
      console.error('[ANTIKUDETA] No pude reagregar:', err.message);
    }
  }

  // 3) Opcional: si hay 2 acciones seguidas, quitar admin a los demás admins
  if (config.antiKudeta.demoteOthers && events.length >= 2) {
    const others = (meta.participants || [])
      .filter((p) => {
        if (!p.admin || p.admin === 'superadmin') return false;
        const nums = participantNumbers(p);
        if (nums.some((n) => botNums.includes(n))) return false;
        if (nums.some((n) => isOwnerNumber(n))) return false;
        if (authorP && p.id === authorP.id) return false;
        return true;
      })
      .map((p) => p.id);

    if (others.length) {
      await sleep(rand(1500, 3000));
      await sock.groupParticipantsUpdate(groupJid, others, 'demote').catch(() => {});
    }
  }

  invalidate(groupJid);

  await sock
    .sendMessage(groupJid, {
      text: `🛡️ *ANTI-KUDETA*\n@${authorNum} fue expulsado por ${
        action === 'remove' ? 'expulsar a alguien' : 'quitar un admin'
      } sin permiso del owner.`,
      mentions: [authorRaw],
    })
    .catch(() => {});
}

module.exports = { antiKudeta };
