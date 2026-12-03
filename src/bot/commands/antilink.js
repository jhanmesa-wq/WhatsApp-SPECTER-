const { getGroup, setGroup } = require('../../utils/helpers');

module.exports = {
  name: 'antilink',
  description: 'Activa o desactiva el antilink: antilink on/off',
  groupOnly: true,
  adminOnly: true,

  async run({ sock, msg, from, args, prefix, commandName, isBotAdmin, config }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });
    const opt = (args[0] || '').toLowerCase();

    if (opt !== 'on' && opt !== 'off') {
      const actual = getGroup(from).antilink ? '✅ activado' : '❌ desactivado';
      return reply(`🚫 *Antilink*\nEstado: ${actual}\n\nUsa:\n${prefix}${commandName} on\n${prefix}${commandName} off`);
    }

    setGroup(from, { antilink: opt === 'on' });

    if (opt === 'off') return reply('❌ Antilink *desactivado* en este grupo.');

    const modo = config.moderation.antilinkMode === 'all' ? 'cualquier link' : 'links de grupos de WhatsApp';
    const accion = config.moderation.antilinkKick ? 'borra el mensaje y expulsa' : 'borra el mensaje';
    let text = `✅ Antilink *activado*.\nDetecta: ${modo}.\nAcción: ${accion}.\nLos admins y owners no se tocan.`;
    if (!isBotAdmin) text += '\n\n⚠️ Necesito ser *admin* del grupo para borrar mensajes y expulsar.';
    return reply(text);
  },
};
