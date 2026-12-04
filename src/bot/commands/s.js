const { getMedia } = require('../../utils/media');
const { imageToWebp, videoToWebp, addExif } = require('../../utils/sticker');

const MAX_INPUT = 20 * 1024 * 1024;

module.exports = {
  name: 's',
  aliases: ['sticker', 'stiker'],
  description: 'Crea un sticker de una foto o video (envía o responde)',

  async run({ sock, msg, from, prefix, commandName, config }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });
    const react = (emoji) => sock.sendMessage(from, { react: { text: emoji, key: msg.key } });

    let media;
    try {
      media = await getMedia(sock, msg);
    } catch (err) {
      return reply(`❌ No pude descargar el archivo:\n${err.message}`);
    }

    if (!media || !['imageMessage', 'videoMessage', 'stickerMessage'].includes(media.type)) {
      return reply(`🖼️ Envía o responde a una *foto*, *video* o *sticker* con:\n${prefix}${commandName}`);
    }
    if (media.buffer.length > MAX_INPUT) return reply('❌ El archivo es demasiado grande (máximo 20 MB).');

    await react('⏳');

    try {
      let webp;

      if (media.type === 'imageMessage') {
        webp = await imageToWebp(media.buffer);
      } else if (media.type === 'videoMessage') {
        const res = await videoToWebp(media.buffer);
        webp = res.buffer;
        if (webp.length > 1024 * 1024) {
          await react('❌');
          return reply('❌ El sticker quedó demasiado pesado. Usa un video más corto o más simple.');
        }
      } else {
        // Ya es sticker: se vuelve a firmar con el pack y autor del bot
        webp = media.buffer;
      }

      const final = await addExif(webp, config.sticker.packname, config.sticker.author);

      await sock.sendMessage(from, { sticker: final }, { quoted: msg });
      await react('✅');
    } catch (err) {
      console.error('[S]', err);
      await react('❌');
      await reply(`⚠️ No se pudo crear el sticker:\n${err.message || err}`);
    }
  },
};
