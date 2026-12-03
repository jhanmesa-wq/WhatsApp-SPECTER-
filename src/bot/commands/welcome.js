const { getGroup, setGroup } = require('../../utils/helpers');

module.exports = {
  name: 'welcome',
  aliases: ['bienvenida'],
  description: 'Bienvenida y despedida con foto: welcome on/off',
  groupOnly: true,
  adminOnly: true,

  async run({ sock, msg, from, args, prefix, commandName }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });
    const opt = (args[0] || '').toLowerCase();

    if (opt !== 'on' && opt !== 'off') {
      const actual = getGroup(from).welcome ? '✅ activada' : '❌ desactivada';
      return reply(`👋 *Bienvenida y despedida*\nEstado: ${actual}\n\nUsa:\n${prefix}${commandName} on\n${prefix}${commandName} off`);
    }

    setGroup(from, { welcome: opt === 'on' });

    return reply(
      opt === 'on'
        ? '✅ Bienvenida y despedida *activadas*.\nCuando alguien entre o salga, mando un mensaje con su foto de perfil.'
        : '❌ Bienvenida y despedida *desactivadas*.'
    );
  },
};
