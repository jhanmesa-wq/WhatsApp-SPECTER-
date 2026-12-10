const { getGroup, setGroup } = require('../../utils/helpers');
const { spawnDrop, activeDrop } = require('../maletin');

module.exports = {
  name: 'maletin',
  aliases: ['maletín', 'maleta'],
  description: 'Activa los maletines con dinero en este grupo: maletin on/off',
  groupOnly: true,
  adminOnly: true,
  mainOnly: true,

  async run({ sock, msg, from, args, isOwner, prefix, commandName, config }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });
    const opt = (args[0] || '').toLowerCase();
    const mins = Math.round(config.maletin.everyMs / 60000);
    const exp = Math.round(config.maletin.expireMs / 60000);

    // Solo el owner: soltar uno ahora mismo (para probar)
    if (opt === 'ahora' || opt === 'now') {
      if (!isOwner) return reply('👑 Solo el owner del bot puede soltar un maletín al instante.');
      if (activeDrop(from)) return reply('💼 Ya hay un maletín esperando en este grupo.');
      const ok = await spawnDrop(sock, from);
      return ok ? undefined : reply('⚠️ No pude soltar el maletín. Revisa el log.');
    }

    if (opt !== 'on' && opt !== 'off') {
      const actual = getGroup(from).maletin ? '✅ activado' : '❌ desactivado';
      return reply(`💼 *Maletines*\nEstado: ${actual}\n\nUsa:\n${prefix}${commandName} on\n${prefix}${commandName} off`);
    }

    setGroup(from, { maletin: opt === 'on' });

    if (opt === 'off') return reply('❌ Maletines *desactivados* en este grupo.');

    return reply(
      `✅ Maletines *activados*.\n\n` +
        `Cada ~${mins} minutos puede aparecer un maletín con soles en *uno* de los grupos que lo tengan activado (elegido al azar).\n` +
        `Se agarra con *${prefix}agarrar* y vence a los ${exp} minutos.`
    );
  },
};
