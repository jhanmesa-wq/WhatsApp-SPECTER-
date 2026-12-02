const {
  findViewOnce,
  getContextInfo,
  getCached,
  downloadFromQuoted,
} = require('../../utils/viewonce');

module.exports = {
  name: 'ver',
  aliases: ['revelar', 'read'],
  description: 'Revela una foto, video o audio de "ver una vez" (responde al mensaje)',

  async run({ sock, msg, from, prefix, commandName }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });

    const ctx = getContextInfo(msg.message);
    if (!ctx || !ctx.quotedMessage) {
      return reply(
        `👁️ Responde a un mensaje de *ver una vez* con:\n${prefix}${commandName}`
      );
    }

    // 1) Buscar en la memoria del bot (se guarda al llegar el mensaje)
    let result = ctx.stanzaId ? getCached(ctx.stanzaId) : null;

    // 2) Plan B: descargar directo del mensaje citado
    if (!result) {
      try {
        result = await downloadFromQuoted(sock, ctx);
      } catch (err) {
        console.error('[VER] Plan B falló:', err.message);
      }
    }

    if (!result) {
      const isViewOnce = Boolean(findViewOnce(ctx.quotedMessage));
      return reply(
        isViewOnce
          ? '⚠️ No pude recuperarlo. Solo puedo revelar mensajes de "ver una vez" que llegaron mientras el bot estaba encendido (y hasta 30 min después).'
          : '❌ Ese mensaje no es de "ver una vez" o ya no está disponible.'
      );
    }

    await sock.sendMessage(from, { react: { text: '👁️', key: msg.key } });

    const options = { quoted: msg };

    if (result.type === 'imageMessage') {
      return sock.sendMessage(
        from,
        {
          image: result.buffer,
          caption: result.caption || '👁️ Mensaje revelado',
        },
        options
      );
    }

    if (result.type === 'videoMessage') {
      return sock.sendMessage(
        from,
        {
          video: result.buffer,
          caption: result.caption || '👁️ Mensaje revelado',
          mimetype: result.mimetype || 'video/mp4',
        },
        options
      );
    }

    if (result.type === 'audioMessage') {
      return sock.sendMessage(
        from,
        {
          audio: result.buffer,
          mimetype: result.mimetype || 'audio/mp4',
          ptt: result.ptt,
        },
        options
      );
    }

    return reply('⚠️ Ese tipo de mensaje aún no está soportado.');
  },
};
