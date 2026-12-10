const { takeToken, releaseToken } = require('../../utils/youtube');
const { sendYoutube } = require('../../utils/ytsend');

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
        await sendYoutube(
          sock,
          from,
          msg,
          {
            videoId: entry.videoId,
            title: entry.title,
            url: `https://www.youtube.com/watch?v=${entry.videoId}`,
          },
          kind,
          config
        );
        await react('✅');
      } catch (err) {
        console.error('[YTGET]', err);
        releaseToken(token); // falló: se devuelve el uso para poder reintentar
        await react('❌');
        await reply(`⚠️ ${err.message || err}\n\nPuedes volver a tocar el botón.`);
      }
    })();
  },
};
