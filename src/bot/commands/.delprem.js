const { getUser, removePremium, numberToJid } = require('../../utils/helpers');
const { resolveTarget } = require('../../utils/message');

module.exports = {
  name: 'delprem',
  aliases: ['quitarpremium'],
  description: 'Quita a un usuario premium',
  ownerOnly: true,

  async run({ sock, msg, from, text, prefix, commandName }) {
    const reply = (t, mentions) => sock.sendMessage(from, { text: t, ...(mentions ? { mentions } : {}) }, { quoted: msg });

    const number = await resolveTarget(sock, msg, text, from);
    if (!number) {
      return reply(`💎 Indica a quién quitar:\n\n${prefix}${commandName} 5210000000000\n${prefix}${commandName} @mención`);
    }

    if (!getUser(number).premium) return reply(`ℹ️ @${number} no es premium.`, [numberToJid(number)]);

    removePremium(number);
    return reply(`✅ @${number} ya no es premium.`, [numberToJid(number)]);
  },
};
