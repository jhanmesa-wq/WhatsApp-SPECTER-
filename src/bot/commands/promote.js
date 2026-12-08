const { numberToJid } = require('../../utils/helpers');
const { resolveTarget } = require('../../utils/message');
const { getMeta, invalidate, findParticipant } = require('../../utils/groups');

module.exports = {
  name: 'promote',
  aliases: ['daradmin', 'ascender'],
  description: 'Da admin a un miembro: promote @usuario',
  groupOnly: true,
  adminOnly: true,
  botAdminOnly: true,
  mainOnly: true,

  async run({ sock, msg, from, text, prefix, commandName }) {
    const reply = (t, mentions) =>
      sock.sendMessage(from, { text: t, ...(mentions ? { mentions } : {}) }, { quoted: msg });

    const number = await resolveTarget(sock, msg, text, from);
    if (!number) {
      return reply(`👑 Indica a quién dar admin:\n\n${prefix}${commandName} @mención\n(o responde a su mensaje con ${prefix}${commandName})`);
    }

    try {
      const meta = await getMeta(sock, from, true);
      const p = findParticipant(meta, number);
      if (!p) return reply('❌ Esa persona no está en el grupo.');
      if (p.admin) return reply(`ℹ️ @${number} ya es admin.`, [numberToJid(number)]);

      await sock.groupParticipantsUpdate(from, [p.id], 'promote');
      invalidate(from);
      return reply(`👑 @${number} ahora es *admin* del grupo.`, [numberToJid(number)]);
    } catch (err) {
      console.error('[PROMOTE]', err);
      return reply(`⚠️ No se pudo dar admin:\n${err.message || err}`);
    }
  },
};
