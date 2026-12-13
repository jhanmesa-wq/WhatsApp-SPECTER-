const { getGroup, setGroup } = require('../../utils/helpers');

module.exports = {
  name: 'bot',
  aliases: ['botonoff'],
  description: 'Enciende o apaga el bot en este grupo: bot on/off',
  groupOnly: true,
  adminOnly: true,

  async run({ sock, msg, from, args, prefix, commandName }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });
    const opt = (args[0] || '').toLowerCase();

    if (opt !== 'on' && opt !== 'off') {
      const actual = getGroup(from).botoff ? '❌ apagado' : '✅ encendido';
      return reply(`🤖 *Bot en este grupo*\nEstado: ${actual}\n\nUsa:\n${prefix}${commandName} on\n${prefix}${commandName} off`);
    }

    setGroup(from, { botoff: opt === 'off' });

    if (opt === 'off') {
      return reply(`😴 Bot *apagado* en este grupo. No responderá comandos hasta que un admin use *${prefix}${commandName} on*.`);
    }
    return reply('✅ Bot *encendido* en este grupo.');
  },
};
