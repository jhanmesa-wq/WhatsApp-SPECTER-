const { getQuotedText } = require('../../utils/media');
const { sendButtons, quickReply } = require('../../utils/interactive');
const { extractVideoId, createToken } = require('../../utils/youtube');

module.exports = {
  name: 'play',
  aliases: ['yt', 'youtube'],
  description: 'Busca en YouTube y te deja elegir audio o video',

  async run({ sock, msg, from, text, senderNumber, prefix, commandName, config }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });
    const react = (emoji) => sock.sendMessage(from, { react: { text: emoji, key: msg.key } });

    let yts;
    try {
      yts = require('yt-search');
    } catch {
      return reply('⚠️ Falta la librería "yt-search". Instálala con: npm install yt-search');
    }

    const input = (text || getQuotedText(msg.message) || '').trim();
    if (!input) {
      return reply(`🎵 *YouTube*\n\nEjemplo:\n${prefix}${commandName} Andrea Bad Bunny\n${prefix}${commandName} https://youtu.be/xxxxxxxxxxx`);
    }

    await react('⏳');

    try {
      const id = extractVideoId(input);
      let video;

      if (id) {
        video = await yts({ videoId: id });
      } else {
        const result = await yts(input);
        video = result && result.videos && result.videos[0];
      }

      if (!video || !video.videoId) {
        await react('❌');
        return reply('❌ No encontré ese video.');
      }

      const seconds = video.seconds || (video.duration && video.duration.seconds) || 0;
      const max = config.youtube.maxMinutes;
      if (seconds > max * 60) {
        await react('❌');
        return reply(`❌ El video dura demasiado (máximo ${max} minutos).`);
      }

      const token = createToken({
        videoId: video.videoId,
        title: video.title,
        number: senderNumber,
        chat: from,
      });

      const stamp = video.timestamp || (video.duration && video.duration.timestamp) || '-';
      const author = (video.author && video.author.name) || 'Desconocido';
      const url = `https://www.youtube.com/watch?v=${video.videoId}`;
      const thumb = video.thumbnail || video.image || null;

      const info =
`🎵 *${video.title}*

👤 ${author}
⏱️ ${stamp}
👁️ ${Number(video.views || 0).toLocaleString('es')} vistas
📅 ${video.ago || video.uploadDate || '-'}
🔗 ${url}`;

      const audioId = `${prefix}ytget ${token} audio`;
      const videoIdCmd = `${prefix}ytget ${token} video`;

      // Botones de un solo uso (si están activados)
      if (config.menuButtons) {
        try {
          await sendButtons(sock, from, {
            text: `${info}\n\n¿Qué formato quieres? (solo puedes elegir una vez)`,
            footer: config.botName,
            imageUrl: thumb,
            buttons: [quickReply('🎵 Audio', audioId), quickReply('🎬 Video', videoIdCmd)],
          });
          await react('✅');
          return;
        } catch (err) {
          console.error('[PLAY] No se pudieron enviar los botones, uso texto:', err.message);
        }
      }

      // Sin botones: se manda la ficha y los comandos para elegir
      const withCmds = `${info}\n\n¿Qué formato quieres? (solo puedes elegir una vez)\n🎵 Audio: ${audioId}\n🎬 Video: ${videoIdCmd}`;
      try {
        if (thumb) await sock.sendMessage(from, { image: { url: thumb }, caption: withCmds }, { quoted: msg });
        else await reply(withCmds);
      } catch {
        await reply(withCmds);
      }
      await react('✅');
    } catch (err) {
      console.error('[PLAY]', err);
      await react('❌');
      await reply(`⚠️ No se pudo buscar el video:\n${err.message || err}`);
    }
  },
};
