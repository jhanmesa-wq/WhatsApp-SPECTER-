const { getUser, addPremium, numberToJid } = require('../../utils/helpers');
const { resolveTarget } = require('../../utils/message');

module.exports = {
  name: 'addprem',
  aliases: ['agregarpremium'],
  description: 'Agrega a un usuario premium',
  ownerOnly: true,

  async run({ sock, msg, from, text, prefix, commandName }) {
    const reply = (t, mentions) => sock.sendMessage(from, { text: t, ...(mentions ? { mentions } : {}) }, { quoted: msg });

    const number = await resolveTarget(sock, msg, text, from);
    if (!number) {
      return reply(`💎 Indica a quién agregar:\n\n${prefix}${commandName} 5210000000000\n${prefix}${commandName} @mención`);
    }

    if (getUser(number).premium) return reply(`ℹ️ @${number} ya es premium.`, [numberToJid(number)]);

    addPremium(number);
    return reply(`✅ @${number} ahora es *premium* 💎`, [numberToJid(number)]);
  },
};
