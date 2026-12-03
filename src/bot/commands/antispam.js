const { getGroup, setGroup } = require('../../utils/helpers');

module.exports = {
  name: 'antispam',
  description: 'Activa o desactiva el antispam: antispam on/off',
  groupOnly: true,
  adminOnly: true,

  async run({ sock, msg, from, args, prefix, commandName, isBotAdmin, config }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });
    const opt = (args[0] || '').toLowerCase();
    const cfg = config.moderation.antispam;

    if (opt !== 'on' && opt !== 'off') {
      const actual = getGroup(from).antispam ? '✅ activado' : '❌ desactivado';
      return reply(`🚨 *Antispam*\nEstado: ${actual}\n\nUsa:\n${prefix}${commandName} on\n${prefix}${commandName} off`);
    }

    setGroup(from, { antispam: opt === 'on' });

    if (opt === 'off') return reply('❌ Antispam *desactivado* en este grupo.');

    let text =
      `✅ Antispam *activado*.\n\n` +
      `Si alguien manda más de ${cfg.maxRepeats} mensajes repetidos, cierro el grupo, mando una advertencia y lo abro de nuevo a los ${Math.round(cfg.closeMs / 1000)} segundos.`;
    if (!isBotAdmin) text += '\n\n⚠️ Necesito ser *admin* del grupo para poder cerrarlo.';
    return reply(text);
  },
};
