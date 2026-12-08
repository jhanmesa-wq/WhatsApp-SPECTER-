const { resolveVideo, checkLength, sendYoutube } = require('../../utils/ytsend');

const COOLDOWN_MS = 15 * 1000;
const busy = new Set();
const last = new Map();

module.exports = {
  name: 'ytmp3',
  aliases: ['ytaudio'],
  description: 'Descarga el audio de un video de YouTube: ytmp3 <link>',

  async run({ sock, msg, from, text, senderNumber, prefix, commandName, config }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });
    const react = (emoji) => sock.sendMessage(from, { react: { text: emoji, key: msg.key } });

    const input = String(text || '').trim().split(/\s+/)[0];
    if (!input) return reply(`🎵 Ejemplo:\n${prefix}${commandName} https://youtu.be/xxxxxxxxxxx`);

    if (busy.has(senderNumber)) return reply('⏳ Tu descarga anterior sigue en proceso.');
    const wait = COOLDOWN_MS - (Date.now() - (last.get(senderNumber) || 0));
    if (wait > 0) return reply(`⏳ Espera ${Math.ceil(wait / 1000)} segundos más.`);

    busy.add(senderNumber);
    last.set(senderNumber, Date.now());
    await react('⏳');

    (async () => {
      try {
        const video = await resolveVideo(input);
        checkLength(video, config);
        await sendYoutube(sock, from, msg, video, 'audio', config);
        await react('✅');
      } catch (err) {
        console.error('[YTMP3]', err);
        await react('❌');
        await reply(`⚠️ ${err.message || err}`);
      } finally {
        busy.delete(senderNumber);
      }
    })();
  },
};
