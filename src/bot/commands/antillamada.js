const { jidToNumber } = require('../../utils/helpers');

module.exports = {
  name: 'antillamada',
  aliases: ['anticall', 'antillamadas'],
  description: 'Rechaza automáticamente las llamadas al bot: antillamada on/off',

  async run({ sock, msg, from, args, senderNumber, isOwner, prefix, commandName }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });
    const { isCallBlocked, setCallBlocked } = require('../groupFeatures');

    const botNumber = jidToNumber(sock.user && sock.user.id);

    // Solo owners del bot o el dueño de esta cuenta (en un sub-bot, quien lo vinculó)
    if (!isOwner && senderNumber !== botNumber) {
      return reply('❌ Este comando es solo para el dueño del bot.');
    }

    const opt = (args[0] || '').toLowerCase();

    if (opt !== 'on' && opt !== 'off') {
      const actual = isCallBlocked(botNumber) ? '✅ activado' : '❌ desactivado';
      return reply(`📵 *Anti-llamada*\nEstado: ${actual}\n\nUsa:\n${prefix}${commandName} on\n${prefix}${commandName} off`);
    }

    setCallBlocked(botNumber, opt === 'on');

    if (opt === 'off') return reply('❌ Anti-llamada *desactivado*. Las llamadas ya no se rechazan.');
    return reply('✅ Anti-llamada *activado*. Rechazaré cualquier llamada que reciba este número.');
  },
};
