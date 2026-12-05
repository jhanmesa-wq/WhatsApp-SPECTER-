const { jidToNumber } = require('../../utils/helpers');
const { participantNumbers } = require('../../utils/groups');
const { groupUsers, sinceTs } = require('../activity');

const DAY = 86400000;

module.exports = {
  name: 'fantasmas',
  aliases: ['inactivos', 'ghost'],
  description: 'Menciona a quienes no escriben en el grupo (por defecto 10 días)',
  groupOnly: true,
  adminOnly: true,
  mainOnly: true,

  async run({ sock, msg, from, args, groupMeta, config }) {
    const reply = (t, mentions) =>
      sock.sendMessage(from, { text: t, ...(mentions ? { mentions } : {}) }, { quoted: msg });

    if (!groupMeta) return reply('❌ No pude leer los datos del grupo.');

    const days = Math.min(90, Math.max(1, parseInt(args[0], 10) || config.inactive.days));
    const now = Date.now();
    const cutoff = now - days * DAY;

    const users = groupUsers(from);
    const trackedDays = (now - sinceTs()) / DAY;
    const botNums = [sock.user && sock.user.id, sock.user && sock.user.lid].filter(Boolean).map(jidToNumber);

    const inactive = (groupMeta.participants || []).filter((p) => {
      const nums = participantNumbers(p);
      if (nums.some((n) => botNums.includes(n))) return false;
      const lastMsg = Math.max(0, ...nums.map((n) => users[n] || 0));
      return lastMsg < cutoff;
    });

    if (!inactive.length) {
      return reply(`✅ Nadie lleva ${days} días sin escribir. ¡Grupo activo!`);
    }

    const max = config.inactive.maxListed;
    const shown = inactive.slice(0, max);
    const extra = inactive.length - shown.length;

    let text = `👻 *FANTASMAS* (${inactive.length})\nNo han escrito en los últimos ${days} días:\n\n`;
    text += shown.map((p) => `➤ @${jidToNumber(p.id)}`).join('\n');
    if (extra > 0) text += `\n\n…y ${extra} más.`;

    if (trackedDays < days) {
      const d = Math.max(1, Math.round(trackedDays * 10) / 10);
      text += `\n\n⚠️ Solo llevo *${d} día(s)* contando mensajes, así que esta lista es de quienes no han escrito desde que empecé. Será más exacta pasados ${days} días.`;
    }

    return reply(text, shown.map((p) => p.id));
  },
};
