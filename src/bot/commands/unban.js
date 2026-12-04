const { numberToJid } = require('../../utils/helpers');
const { resolveTarget } = require('../../utils/message');
const { unbanUser } = require('../bans');

module.exports = {
  name: 'unban',
  aliases: ['desbanear'],
  description: 'Quita el ban a un usuario',
  groupOnly: true,
  adminOnly: true,
  mainOnly: true,

  async run({ sock, msg, from, text, prefix, commandName }) {
    const reply = (t, mentions) =>
      sock.sendMessage(from, { text: t, ...(mentions ? { mentions } : {}) }, { quoted: msg });

    const number = await resolveTarget(sock, msg, text, from);
    if (!number) {
      return reply(`✅ Indica a quién perdonar:\n\n${prefix}${commandName} 5210000000000\n${prefix}${commandName} @mención`);
    }

    const existed = unbanUser(from, number);
    if (!existed) return reply(`ℹ️ @${number} no estaba baneado.`, [numberToJid(number)]);

    return reply(`✅ @${number} ya no está baneado. Ya puede volver a entrar al grupo.`, [numberToJid(number)]);
  },
};
