const db = require('../../database/db');
const { prepareMenuVideo, resetMenuVideo } = require('../../utils/menuVideo');

module.exports = {
  name: 'setmenuvideo',
  aliases: ['videomenu', 'menuvideo'],
  description: 'Define el video pequeño del menú con un link (o "off" para quitarlo)',
  ownerOnly: true,
  mainOnly: true,

  async run({ sock, msg, from, args, prefix, commandName }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });
    const react = (emoji) => sock.sendMessage(from, { react: { text: emoji, key: msg.key } });

    const input = (args[0] || '').trim();
    if (!input) {
      return reply(
        `🎬 Indica el link del video (mp4, webm, gif...):\n\n${prefix}${commandName} https://sitio.com/video.mp4\n${prefix}${commandName} off\n\nSe usarán los primeros segundos, sin audio y en tamaño pequeño.`
      );
    }

    const settings = db.get('settings', {});

    if (/^(off|quitar|borrar)$/i.test(input)) {
      delete settings.menuVideoUrl;
      db.save('settings');
      resetMenuVideo();
      return reply('✅ Video del menú eliminado.');
    }

    await react('⏳');

    try {
      // Se descarga y convierte ahora mismo, para confirmar que el link sirve
      const buf = await prepareMenuVideo(input);

      settings.menuVideoUrl = input;
      db.save('settings');

      await react('✅');
      await sock.sendMessage(
        from,
        {
          video: buf,
          mimetype: 'video/mp4',
          gifPlayback: true,
          caption: '✅ Video del menú configurado. Así se verá.',
        },
        { quoted: msg }
      );
    } catch (err) {
      console.error('[SETMENUVIDEO]', err);
      await react('❌');
      await reply(`⚠️ No pude usar ese link:\n${err.message || err}`);
    }
  },
};
