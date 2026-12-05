const db = require('../../database/db');
const { fetchBuffer } = require('../../utils/safeFetch');
const { toVoiceNote } = require('../../utils/audio');
const { resetGreetingCache } = require('../autoreply');

module.exports = {
  name: 'setsaludo',
  aliases: ['audiosaludo'],
  description: 'Define el audio del saludo con un link (o "off" para quitarlo)',
  ownerOnly: true,
  mainOnly: true,

  async run({ sock, msg, from, args, prefix, commandName }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });
    const input = (args[0] || '').trim();

    if (!input) {
      return reply(`🔊 Indica el link del audio (mp3, ogg, m4a...):\n\n${prefix}${commandName} https://sitio.com/audio.mp3\n${prefix}${commandName} off`);
    }

    const settings = db.get('settings', {});

    if (/^(off|quitar|borrar)$/i.test(input)) {
      delete settings.greetingUrl;
      db.save('settings');
      resetGreetingCache();
      return reply('✅ Audio de saludo eliminado.');
    }

    await sock.sendMessage(from, { react: { text: '⏳', key: msg.key } });

    try {
      // Se descarga y convierte ahora mismo, para confirmar que el link sirve
      const raw = await fetchBuffer(input, { maxBytes: 10 * 1024 * 1024 });
      const ogg = await toVoiceNote(raw, null, 30);

      settings.greetingUrl = input;
      db.save('settings');
      resetGreetingCache();

      await sock.sendMessage(from, { react: { text: '✅', key: msg.key } });
      await reply('✅ Audio configurado. Así se escuchará:');
      await sock.sendMessage(from, { audio: ogg, mimetype: 'audio/ogg; codecs=opus', ptt: true }, { quoted: msg });
    } catch (err) {
      console.error('[SETSALUDO]', err);
      await sock.sendMessage(from, { react: { text: '❌', key: msg.key } });
      await reply(`⚠️ No pude usar ese link:\n${err.message || err}`);
    }
  },
};
