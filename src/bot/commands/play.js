const { getQuotedText } = require('../../utils/media');
const { sendButtons, quickReply } = require('../../utils/interactive');
const { extractVideoId, createToken } = require('../../utils/youtube');
const { search } = require('../../utils/ytsearch');

module.exports = {
  name: 'play',
  aliases: ['yt', 'youtube'],
  description: 'Busca en YouTube y te deja elegir audio o video',

  async run({ sock, msg, from, text, senderNumber, prefix, commandName, config }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });
    const react = (emoji) => sock.sendMessage(from, { react: { text: emoji, key: msg.key } });

    const input = (text || getQuotedText(msg.message) || '').trim();
    if (!input) {
      return reply(`🎵 *YouTube*\n\nEjemplo:\n${prefix}${commandName} Andrea Bad Bunny\n${prefix}${commandName} https://youtu.be/xxxxxxxxxxx`);
    }

    await react('⏳');

    try {
      const id = extractVideoId(input);
      const results = await search(id || input);
      const video = id ? results.find((v) => v.videoId === id) : results[0];

      if (!video) {
        await react('❌');
        return reply('❌ No encontré ese video. Prueba con otras palabras.');
      }

      if (!video.seconds) {
        await react('❌');
        return reply('❌ Ese video es una transmisión en vivo o no tiene duración.');
      }
      const max = config.youtube.maxMinutes;
      if (video.seconds > max * 60) {
        await react('❌');
        return reply(`❌ El video dura demasiado (máximo ${max} minutos).`);
      }

      // Texto de la ficha (siempre sale, con los comandos escritos por si los botones no se ven)
      const caption =
`🎵 *${video.title}*

📺 Canal: ${video.authorName || 'Desconocido'}
⏱️ Duración: ${video.timestamp}
👁️ Vistas: ${video.views.toLocaleString('es-PE')}
📅 Subido: ${video.ago || '-'}
🔗 ${video.url}

Elige el formato (solo una vez con los botones):
🎵 Audio: ${prefix}ytmp3 ${video.url}
🎬 Video: ${prefix}ytmp4 ${video.url}`;

      try {
        if (video.thumbnail) await sock.sendMessage(from, { image: { url: video.thumbnail }, caption }, { quoted: msg });
        else await reply(caption);
      } catch {
        await reply(caption);
      }

      // Botones de un solo uso (después de la ficha). Si no se ven, la ficha ya trae los comandos.
      if (config.menuButtons) {
        try {
          const token = createToken({ videoId: video.videoId, title: video.title, number: senderNumber, chat: from });
          await sendButtons(sock, from, {
            text: '👇 ¿Qué formato quieres? (solo puedes elegir una vez)',
            footer: config.botName,
            buttons: [
              quickReply('🎵 Audio', `${prefix}ytget ${token} audio`),
              quickReply('🎬 Video', `${prefix}ytget ${token} video`),
            ],
          });
        } catch (err) {
          console.error('[PLAY] Botones omitidos:', err.message);
        }
      }

      await react('✅');
    } catch (err) {
      console.error('[PLAY]', err);
      await react('❌');
      await reply(`⚠️ No se pudo buscar el video:\n${err.message || err}`);
    }
  },
};
