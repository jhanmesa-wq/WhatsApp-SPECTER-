const { getMedia } = require('../../utils/media');
const {
  soundStickerSupported,
  videoToWebp,
  extractAudioOpus,
  addExif,
  sendSoundSticker,
} = require('../../utils/sticker');

const MAX_INPUT = 20 * 1024 * 1024;

module.exports = {
  name: 'saudio',
  aliases: ['soundsticker', 'stikersuara', 'stickeraudio'],
  description: 'Crea un sticker animado con el audio de un video (responde al video)',

  async run({ sock, msg, from, prefix, commandName, config }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });
    const react = (emoji) => sock.sendMessage(from, { react: { text: emoji, key: msg.key } });

    if (!soundStickerSupported()) {
      return reply(
        '⚠️ Tu versión de Baileys no soporta stickers con audio (StickerMessage.audioMessage). Hay que actualizar la librería. Corre "npm run check" para comprobar qué versión sí lo soporta.'
      );
    }

    let media;
    try {
      media = await getMedia(sock, msg);
    } catch (err) {
      return reply(`❌ No pude descargar el video:\n${err.message}`);
    }

    if (!media || media.type !== 'videoMessage') {
      return reply(
        `🔊 *Sticker con audio*\n\nEnvía o responde a un *video con sonido* con:\n${prefix}${commandName}\n\nEl sticker queda animado y con el audio del video (hasta 6 segundos).`
      );
    }
    if (media.buffer.length > MAX_INPUT) return reply('❌ El video es demasiado grande (máximo 20 MB).');

    await react('⏳');

    try {
      const { buffer: webp, seconds } = await videoToWebp(media.buffer);

      if (webp.length > 1024 * 1024) {
        await react('❌');
        return reply('❌ El sticker quedó demasiado pesado. Usa un video más corto o más simple.');
      }

      // Si el video no tiene audio, falla aquí antes de mandar nada
      const ogg = await extractAudioOpus(media.buffer, seconds);

      const final = await addExif(webp, config.sticker.packname, config.sticker.author);

      await sendSoundSticker(sock, from, final, ogg, msg, true);
      await react('✅');
    } catch (err) {
      console.error('[SAUDIO]', err);
      await react('❌');
      await reply(`⚠️ No se pudo crear el sticker con audio:\n${err.message || err}`);
    }
  },
};
