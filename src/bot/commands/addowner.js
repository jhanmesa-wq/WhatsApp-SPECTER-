const { isOwnerNumber, addOwner, numberToJid } = require('../../utils/helpers');
const { resolveTarget } = require('../../utils/message');

module.exports = {
  name: 'addowner',
  aliases: ['agregarowner'],
  description: 'Agrega un número como owner',
  ownerOnly: true,

  async run({ sock, msg, from, text, prefix, commandName }) {
    const reply = (t, mentions) => sock.sendMessage(from, { text: t, ...(mentions ? { mentions } : {}) }, { quoted: msg });

    const number = await resolveTarget(sock, msg, text, from);
    if (!number) {
      return reply(
        `👑 Indica a quién agregar:\n\n${prefix}${commandName} 5210000000000\n${prefix}${commandName} @mención\n(o responde a su mensaje con ${prefix}${commandName})\n\nSi la mención no funciona, escribe el número completo con código de país.`
      );
    }

    if (isOwnerNumber(number)) return reply(`ℹ️ @${number} ya es owner.`, [numberToJid(number)]);

    addOwner(number);
    return reply(`✅ @${number} ahora es *owner* y puede usar todos los comandos.`, [numberToJid(number)]);
  },
};
