const { soundStickerSupported, getQuotedSticker, downloadNode, sendSoundSticker } = require('../../utils/sticker');

module.exports = {
  name: 'canals',
  aliases: ['canalaudio', 'sendch'],
  description: 'Publica en tu canal un sticker con audio (responde al sticker)',
  ownerOnly: true,
  mainOnly: true,

  async run({ sock, msg, from, prefix, commandName, config }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });

    if (!config.channelJid || !config.channelJid.endsWith('@newsletter')) {
      return reply('⚠️ Falta configurar CHANNEL_JID en las variables de entorno (termina en @newsletter).');
    }

    if (!soundStickerSupported()) {
      return reply('⚠️ Tu versión de Baileys no soporta stickers con audio. Corre "npm run check" para comprobar qué versión sí lo soporta.');
    }

    const { sticker, audio } = getQuotedSticker(msg);
    if (!sticker || !audio) {
      return reply(`🔊 Responde a un *sticker con audio* con:\n${prefix}${commandName}`);
    }

    try {
      const [webp, ogg] = await Promise.all([
        downloadNode(sticker, 'sticker'),
        downloadNode(audio, 'audio'),
      ]);

      await sendSoundSticker(sock, config.channelJid, webp, ogg, null, Boolean(sticker.isAnimated));
      await reply('✅ Publicado en el canal.');
    } catch (err) {
      console.error('[CANALS]', err);
      await reply(`⚠️ No se pudo publicar en el canal:\n${err.message || err}\n\nRecuerda que la cuenta del bot debe ser admin o dueña del canal.`);
    }
  },
};
