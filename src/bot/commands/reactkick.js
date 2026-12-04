const { getGroup, setGroup } = require('../../utils/helpers');

module.exports = {
  name: 'reactkick',
  aliases: ['kickreact', 'expulsarreaccion'],
  description: 'Expulsar reaccionando con 🦶 o ☠️: reactkick on/off',
  groupOnly: true,
  adminOnly: true,
  mainOnly: true,

  async run({ sock, msg, from, args, isBotAdmin, prefix, commandName, config }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });
    const opt = (args[0] || '').toLowerCase();
    const emojis = config.reactKick.emojis.join(' ');

    if (opt !== 'on' && opt !== 'off') {
      const actual = getGroup(from).reactkick ? '✅ activado' : '❌ desactivado';
      return reply(`🦶 *Expulsar con reacción*\nEstado: ${actual}\nEmojis: ${emojis}\n\nUsa:\n${prefix}${commandName} on\n${prefix}${commandName} off`);
    }

    setGroup(from, { reactkick: opt === 'on' });

    if (opt === 'off') return reply('❌ Expulsar con reacción *desactivado* en este grupo.');

    let text =
      `✅ Expulsar con reacción *activado*.\n\n` +
      `Cuando un admin reaccione con ${emojis} al mensaje de alguien, esa persona será expulsada.\n` +
      `Los admins y owners no se pueden expulsar.`;
    if (!isBotAdmin) text += '\n\n⚠️ Necesito ser *admin* del grupo para expulsar.';
    return reply(text);
  },
};
