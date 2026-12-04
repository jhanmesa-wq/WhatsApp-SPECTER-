const { numberToJid } = require('../../utils/helpers');
const { resolveTarget } = require('../../utils/message');
const { kickUser } = require('../bans');

module.exports = {
  name: 'kick',
  aliases: ['expulsar', 'sacar'],
  description: 'Expulsa a un usuario del grupo',
  groupOnly: true,
  adminOnly: true,
  botAdminOnly: true,
  mainOnly: true,

  async run({ sock, msg, from, text, prefix, commandName }) {
    const reply = (t, mentions) =>
      sock.sendMessage(from, { text: t, ...(mentions ? { mentions } : {}) }, { quoted: msg });

    const number = await resolveTarget(sock, msg, text, from);
    if (!number) {
      return reply(
        `👢 Indica a quién expulsar:\n\n${prefix}${commandName} @mención\n(o responde a su mensaje con ${prefix}${commandName})\n\nSi la mención no funciona, escribe el número completo.`
      );
    }

    try {
      await kickUser(sock, from, number);
      return reply(`👢 @${number} fue expulsado del grupo.`, [numberToJid(number)]);
    } catch (err) {
      return reply(`⚠️ ${err.message}`);
    }
  },
};
