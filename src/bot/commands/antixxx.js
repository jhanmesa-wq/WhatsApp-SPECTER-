const { getGroup, setGroup } = require('../../utils/helpers');

module.exports = {
  name: 'antixxx',
  aliases: ['antinfsw', 'antinsfw', 'antiporno'],
  description: 'Borra imágenes para adultos: antixxx on/off',
  groupOnly: true,
  adminOnly: true,
  mainOnly: true,

  async run({ sock, msg, from, args, isBotAdmin, prefix, commandName, config }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });
    const opt = (args[0] || '').toLowerCase();

    if (opt !== 'on' && opt !== 'off') {
      const actual = getGroup(from).antinsfw ? '✅ activado' : '❌ desactivado';
      return reply(`🔞 *Anti-XXX*\nEstado: ${actual}\n\nUsa:\n${prefix}${commandName} on\n${prefix}${commandName} off`);
    }

    if (opt === 'off') {
      setGroup(from, { antinsfw: false });
      return reply('❌ Anti-XXX *desactivado* en este grupo.');
    }

    if (!config.publicUrl) {
      return reply('⚠️ No puedo activarlo: falta la dirección pública del bot (PUBLIC_URL en las variables de entorno).');
    }

    setGroup(from, { antinsfw: true });

    let text =
      `✅ Anti-XXX *activado*.\n\n` +
      `Cuando alguien mande una imagen que parezca contenido para adultos, la borro y aviso.\n` +
      `Los admins y owners no se analizan.\n\n` +
      `ℹ️ *Privacidad:* para detectarlo, las fotos, stickers y fotogramas de videos del grupo se reducen y se envían a un servicio externo de análisis. El bot no los guarda.`;
    if (!isBotAdmin) text += '\n\n⚠️ Necesito ser *admin* del grupo. Mientras no lo sea, no analizo ninguna imagen.';
    return reply(text);
  },
};
