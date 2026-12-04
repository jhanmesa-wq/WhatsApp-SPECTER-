const { getGroup, setGroup } = require('../../utils/helpers');

module.exports = {
  name: 'antikudeta',
  aliases: ['antikick', 'antiraid'],
  description: 'Protege el grupo: expulsa a quien expulse o quite admin sin permiso del owner',
  groupOnly: true,
  ownerOnly: true,
  mainOnly: true,

  async run({ sock, msg, from, args, isBotAdmin, prefix, commandName, config }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });
    const opt = (args[0] || '').toLowerCase();

    if (opt !== 'on' && opt !== 'off') {
      const actual = getGroup(from).antikudeta ? '✅ activado' : '❌ desactivado';
      return reply(`🛡️ *Anti-kudeta*\nEstado: ${actual}\n\nUsa:\n${prefix}${commandName} on\n${prefix}${commandName} off`);
    }

    setGroup(from, { antikudeta: opt === 'on' });

    if (opt === 'off') return reply('❌ Anti-kudeta *desactivado* en este grupo.');

    let text =
      `✅ Anti-kudeta *activado*.\n\n` +
      `Si un admin expulsa a alguien o le quita el admin a otro, lo expulso y vuelvo a agregar a la persona expulsada.\n\n` +
      `Quedan fuera: los owners del bot y el creador del grupo.\n` +
      `Las acciones del propio bot (como ${prefix}kick o ${prefix}ban) no se castigan.`;

    if (config.antiKudeta.demoteOthers) {
      text += '\n\n⚠️ Con 2 acciones seguidas, también quito el admin a los demás admins.';
    }
    if (!isBotAdmin) text += '\n\n⚠️ Necesito ser *admin* del grupo para que funcione.';

    return reply(text);
  },
};
