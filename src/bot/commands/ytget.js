const { getDownload, takeToken, releaseToken } = require('../../utils/youtube');

module.exports = {
  name: 'ytget',
  description: 'Descarga el audio o video elegido con .play (lo usan los botones)',

  async run({ sock, msg, from, args, senderNumber, config }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });
    const react = (emoji) => sock.sendMessage(from, { react: { text: emoji, key: msg.key } });

    const token = (args[0] || '').toLowerCase();
    const kind = (args[1] || '').toLowerCase();

    if (!/^[a-f0-9]{8}$/.test(token) || !['audio', 'video'].includes(kind)) {
      return reply('ℹ️ Usa primero el comando de búsqueda y elige con los botones.');
    }

    const res = takeToken(token, senderNumber);
    if (res.error === 'expired') return reply('⌛ Esa selección expiró. Vuelve a buscar la canción.');
    if (res.error === 'owner') return reply('⛔ Solo quien hizo la búsqueda puede elegir el formato.');
    if (res.error === 'used') return reply('ℹ️ Ya elegiste un formato para esa búsqueda. Busca de nuevo si quieres otro.');

    const entry = res.entry;
    await react('⏳');

    // En segundo plano para no bloquear la cola de comandos
    (async () => {
      try {
        const format = kind === 'audio' ? 'mp3' : config.youtube.videoQuality;
        const result = await getDownload(entry.videoId, format);
        const safeName = String(entry.title || 'youtube').replace(/[^\w.\- ]/g, '').trim().slice(0, 80) || 'youtube';

        if (kind === 'audio') {
          await sock.sendMessage(
            from,
            { audio: { url: result.url }, mimetype: 'audio/mpeg', fileName: `${safeName}.mp3` },
            { quoted: msg }
          );
        } else {
          await sock.sendMessage(
            from,
            { video: { url: result.url }, mimetype: 'video/mp4', caption: `🎬 ${entry.title}` },
            { quoted: msg }
          );
        }
        await react('✅');
      } catch (err) {
        console.error('[YTGET]', err);
        releaseToken(token); // falló: se devuelve el uso para poder reintentar
        await react('❌');
        await reply(`⚠️ No se pudo descargar:\n${err.message || err}\n\nPuedes volver a tocar el botón.`);
      }
    })();
  },
};
