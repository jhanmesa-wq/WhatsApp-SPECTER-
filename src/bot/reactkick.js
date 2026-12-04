const config = require('../config');
const { getGroup, isOwnerNumber, jidToNumber } = require('../utils/helpers');
const { getRawSender, getSenderJid, ensureSenderKnown } = require('../utils/message');
const {
  getMeta,
  invalidate,
  isAdminOf,
  isBotAdmin,
  findParticipant,
  participantNumbers,
} = require('../utils/groups');

const lastUse = new Map();

const stripVariation = (s) => String(s || '').replace(/\uFE0F/g, '');

async function handleReaction(sock, msg) {
  if (!msg || !msg.message || !msg.key || msg.key.fromMe) return;

  const from = msg.key.remoteJid;
  if (!from || !from.endsWith('@g.us')) return;

  const reaction = msg.message.reactionMessage;
  if (!reaction) return;

  const emoji = stripVariation(reaction.text);
  if (!emoji) return; // reacción quitada

  const allowed = config.reactKick.emojis.map(stripVariation);
  if (!allowed.includes(emoji)) return;

  // Solo en grupos donde un admin lo activó
  if (!getGroup(from).reactkick) return;

  // Ignora reacciones viejas (historial al reconectar)
  const ts = Number(msg.messageTimestamp) || 0;
  if (ts && Math.floor(Date.now() / 1000) - ts > 30) return;

  // Mensaje al que se reaccionó: debe ser de otra persona (no del bot)
  const targetKey = reaction.key;
  if (!targetKey || targetKey.fromMe) return;
  const targetRaw = targetKey.participant;
  if (!targetRaw) return;
  await ensureSenderKnown(sock, msg);
  const reactorRaw = getRawSender(sock, msg);
  const reactorJid = getSenderJid(sock, msg);

  let meta;
  try {
    meta = await getMeta(sock, from);
  } catch {
    return;
  }

  // Quien reacciona debe ser admin del grupo u owner del bot
  const reactorIsAdmin = isAdminOf(meta, [reactorRaw, reactorJid]);
  const reactorIsOwner = isOwnerNumber(jidToNumber(reactorJid));
  if (!reactorIsAdmin && !reactorIsOwner) return;

  if (!isBotAdmin(meta, sock)) return;

  // Un solo uso cada 3 segundos por persona
  const now = Date.now();
  const last = lastUse.get(reactorRaw) || 0;
  if (now - last < 3000) return;
  lastUse.set(reactorRaw, now);

  // Protecciones: nunca admins, owners, el bot ni uno mismo
  const target = findParticipant(meta, jidToNumber(targetRaw));
  if (!target) return;

  const targetNumbers = participantNumbers(target);
  if (target.admin) return;
  if (targetNumbers.some((n) => isOwnerNumber(n))) return;

  const botNums = [sock.user && sock.user.id, sock.user && sock.user.lid].filter(Boolean).map(jidToNumber);
  if (targetNumbers.some((n) => botNums.includes(n))) return;

  const reactor = findParticipant(meta, jidToNumber(reactorRaw));
  if (reactor && reactor.id === target.id) return;

  try {
    await sock.groupParticipantsUpdate(from, [target.id], 'remove');
    invalidate(from);
    await sock
      .sendMessage(from, {
        text: `🦶 @${jidToNumber(target.id)} fue expulsado por @${jidToNumber(reactorRaw)} (reacción ${reaction.text}).`,
        mentions: [target.id, reactorRaw],
      })
      .catch(() => {});
  } catch (err) {
    console.error('[REACTKICK] No pude expulsar:', err.message);
  }
}

module.exports = { handleReaction };
