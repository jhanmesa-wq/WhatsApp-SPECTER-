const { isOwnerNumber, isPrimaryOwner, removeOwner, numberToJid } = require('../../utils/helpers');
const { resolveTarget } = require('../../utils/message');

module.exports = {
  name: 'delowner',
  aliases: ['quitarowner'],
  description: 'Quita a un owner agregado',
  ownerOnly: true,

  async run({ sock, msg, from, text, prefix, commandName }) {
    const reply = (t, mentions) => sock.sendMessage(from, { text: t, ...(mentions ? { mentions } : {}) }, { quoted: msg });

    const number = await resolveTarget(sock, msg, text, from);
    if (!number) {
      return reply(`👑 Indica a quién quitar:\n\n${prefix}${commandName} 5210000000000\n${prefix}${commandName} @mención`);
    }

    if (isPrimaryOwner(number)) {
      return reply('⛔ Ese es el owner principal (viene de OWNER_NUMBER). Solo se quita cambiando la variable en Render.');
    }
    if (!isOwnerNumber(number)) return reply(`ℹ️ @${number} no es owner.`, [numberToJid(number)]);

    removeOwner(number);
    return reply(`✅ @${number} ya no es owner.`, [numberToJid(number)]);
  },
};
