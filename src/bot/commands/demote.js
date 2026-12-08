const { numberToJid, isOwnerNumber, jidToNumber } = require('../../utils/helpers');
const { resolveTarget } = require('../../utils/message');
const { getMeta, invalidate, findParticipant, participantNumbers } = require('../../utils/groups');

module.exports = {
  name: 'demote',
  aliases: ['quitaradmin', 'degradar'],
  description: 'Quita el admin a un miembro: demote @usuario',
  groupOnly: true,
  adminOnly: true,
  botAdminOnly: true,
  mainOnly: true,

  async run({ sock, msg, from, text, prefix, commandName }) {
    const reply = (t, mentions) =>
      sock.sendMessage(from, { text: t, ...(mentions ? { mentions } : {}) }, { quoted: msg });

    const number = await resolveTarget(sock, msg, text, from);
    if (!number) {
      return reply(`🔻 Indica a quién quitar el admin:\n\n${prefix}${commandName} @mención\n(o responde a su mensaje con ${prefix}${commandName})`);
    }

    try {
      const meta = await getMeta(sock, from, true);
      const p = findParticipant(meta, number);
      if (!p) return reply('❌ Esa persona no está en el grupo.');

      const nums = participantNumbers(p);
      const botNums = [sock.user && sock.user.id, sock.user && sock.user.lid].filter(Boolean).map(jidToNumber);

      if (nums.some((n) => botNums.includes(n))) return reply('⛔ No puedo quitarme el admin a mí mismo.');
      if (nums.some((n) => isOwnerNumber(n))) return reply('⛔ No puedo quitarle el admin a un owner del bot.');
      if (p.admin === 'superadmin') return reply('⛔ Esa persona es la creadora del grupo: no se le puede quitar el admin.');
      if (!p.admin) return reply(`ℹ️ @${number} no es admin.`, [numberToJid(number)]);

      await sock.groupParticipantsUpdate(from, [p.id], 'demote');
      invalidate(from);
      return reply(`🔻 @${number} ya no es admin del grupo.`, [numberToJid(number)]);
    } catch (err) {
      console.error('[DEMOTE]', err);
      return reply(`⚠️ No se pudo quitar el admin:\n${err.message || err}`);
    }
  },
};
