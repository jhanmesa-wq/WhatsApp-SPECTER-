const {
  getQuotedSticker,
  downloadNode,
  isAnimatedWebp,
  webpToMp4,
} = require('../../utils/sticker');

module.exports = {
  name: 'tovid',
  aliases: ['avideo', 'tomp4', 'tovideo'],
  description: 'Convierte un sticker animado en video (responde al sticker)',

  async run({ sock, msg, from, prefix, commandName }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });
    const react = (emoji) => sock.sendMessage(from, { react: { text: emoji, key: msg.key } });

    const { sticker, audio } = getQuotedSticker(msg);
    if (!sticker) return reply(`🎬 Responde a un *sticker animado* con:\n${prefix}${commandName}`);

    await react('⏳');

    try {
      const buffer = await downloadNode(sticker, 'sticker');

      if (!isAnimatedWebp(buffer)) {
        await react('❌');
        return reply(`ℹ️ Ese sticker no es animado. Para convertirlo en foto usa ${prefix}toimg`);
      }

      // Si es un sticker con audio, el video conserva el sonido
      let audioBuffer = null;
      if (audio) {
        try {
          audioBuffer = await downloadNode(audio, 'audio');
        } catch (err) {
          console.error('[TOVID] No pude bajar el audio del sticker:', err.message);
        }
      }

      const mp4 = await webpToMp4(buffer, audioBuffer);

      await sock.sendMessage(
        from,
        {
          video: mp4,
          mimetype: 'video/mp4',
          caption: audioBuffer ? '🎬 Sticker convertido a video (con audio).' : '🎬 Sticker convertido a video.',
          gifPlayback: !audioBuffer,
        },
        { quoted: msg }
      );
      await react('✅');
    } catch (err) {
      console.error('[TOVID]', err);
      await react('❌');
      await reply(`⚠️ No se pudo convertir el sticker:\n${err.message || err}`);
    }
  },
};
