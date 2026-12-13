const { getGroup, setGroup } = require('../../utils/helpers');

module.exports = {
  name: 'antiestado',
  aliases: ['antistatus'],
  description: 'Borra los estados de grupo que publiquen los miembros: antiestado on/off',
  groupOnly: true,
  adminOnly: true,

  async run({ sock, msg, from, args, isBotAdmin, prefix, commandName }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });
    const opt = (args[0] || '').toLowerCase();

    if (opt !== 'on' && opt !== 'off') {
      const actual = getGroup(from).antiestado ? '✅ activado' : '❌ desactivado';
      return reply(`🚫 *Anti-estado*\nEstado: ${actual}\n\nUsa:\n${prefix}${commandName} on\n${prefix}${commandName} off`);
    }

    setGroup(from, { antiestado: opt === 'on' });

    if (opt === 'off') return reply('❌ Anti-estado *desactivado* en este grupo.');

    let text =
      '✅ Anti-estado *activado*.\n\n' +
      'Si un miembro publica un estado del grupo, borro el mensaje y le aviso.\n' +
      'Los admins y owners no se tocan.';
    if (!isBotAdmin) text += '\n\n⚠️ Necesito ser *admin* del grupo para borrar mensajes.';
    return reply(text);
  },
};
