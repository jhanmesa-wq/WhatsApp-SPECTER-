const { prepareWAMessageMedia } = require('@whiskeysockets/baileys');
const { getMedia } = require('../../utils/media');
const { getContextInfo } = require('../../utils/viewonce');
const st = require('../../utils/stickerReact');

const toB64 = (v) => (v ? Buffer.from(v).toString('base64') : v);
const num = (j) => String(j || '').split('@')[0].split(':')[0];

module.exports = {
  name: 'rstc',
  aliases: ['reactstc'],
  description: 'Reacciones con sticker: set / reset / auto on|off / número',
  ownerOnly: true,

  async run({ sock, msg, from, isGroup, text, prefix, commandName }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });

    const args = (text || '').trim().split(/\s+/).filter(Boolean);
    const sub = (args[0] || '').toLowerCase();

    const usage =
`🎭 *Reacciones con sticker*

${prefix}${commandName} set  → responde a un sticker para cambiarlo
${prefix}${commandName} reset  → vuelve a los stickers por defecto
${prefix}${commandName} auto on/off  → reacciona solo en este chat
${prefix}${commandName} 15  → responde a un mensaje y reacciona 15 veces (máx 100)

El sticker que pongas con *set* también se usa en la reacción del *${prefix}menu*.`;

    if (!sub) return reply(usage);

    // ---------- auto on/off ----------
    if (sub === 'auto') {
      const mode = (args[1] || '').toLowerCase();
      if (mode === 'on') {
        st.setAutoChat(from, true);
        return reply('✅ Auto reacción con sticker *activada* en este chat.');
      }
      if (mode === 'off') {
        st.setAutoChat(from, false);
        return reply('✅ Auto reacción con sticker *desactivada* en este chat.');
      }
      return reply(`Usa: ${prefix}${commandName} auto on/off`);
    }

    // ---------- reset ----------
    if (sub === 'reset') {
      st.resetStickers();
      return reply('✅ Stickers restablecidos a los de por defecto.');
    }

    // ---------- set ----------
    if (sub === 'set') {
      let media;
      try {
        media = await getMedia(sock, msg);
      } catch (err) {
        return reply(`❌ No pude descargar el sticker:\n${err.message}`);
      }

      if (!media || media.type !== 'stickerMessage') {
        return reply(`❌ Responde a un *sticker* y escribe ${prefix}${commandName} set`);
      }

      try {
        const uploaded = await prepareWAMessageMedia(
          { sticker: media.buffer },
          { upload: sock.waUploadToServer }
        );
        const s = uploaded.stickerMessage;

        const newSticker = {
          url: s.url,
          fileSha256: toB64(s.fileSha256),
          fileEncSha256: toB64(s.fileEncSha256),
          mediaKey: toB64(s.mediaKey),
          mimetype: s.mimetype || 'image/webp',
          directPath: s.directPath,
          fileLength: String(s.fileLength || media.buffer.length),
          mediaKeyTimestamp: String(s.mediaKeyTimestamp || Math.floor(Date.now() / 1000)),
          isAnimated: media.buffer.includes('ANIM'),
          isAvatar: false,
        };

        st.saveStickers([newSticker]);

        // Prueba: reacciona a este mismo mensaje con el sticker nuevo
        const ok = await st.reactWithSticker(sock, msg, 1).catch(() => false);

        return reply(
          ok
            ? '✅ Sticker cambiado. Ya lo usan el menú y las reacciones.'
            : '✅ Sticker guardado, pero tu versión de Baileys no soporta reaccionar con sticker. El menú usará un emoji.'
        );
      } catch (err) {
        console.error('[RSTC set]', err);
        return reply(`❌ No se pudo cambiar el sticker:\n${err.message}`);
      }
    }

    // ---------- número: reaccionar N veces ----------
    if (/^\d+$/.test(sub)) {
      if (!st.isSupported()) {
        return reply('⚠️ Tu versión de Baileys no soporta reacciones con sticker.');
      }

      const ctx = getContextInfo(msg.message);
      if (!ctx || !ctx.stanzaId) {
        return reply(`❌ Responde al mensaje que quieres reaccionar y escribe ${prefix}${commandName} ${sub}`);
      }

      const count = Math.min(Math.max(1, parseInt(sub, 10)), 100);

      const myIds = [sock.user && sock.user.id, sock.user && sock.user.lid].filter(Boolean).map(num);
      const participant = ctx.participant;
      const isMine = participant ? myIds.includes(num(participant)) : false;

      const targetKey = {
        remoteJid: from,
        fromMe: isMine,
        id: ctx.stanzaId,
        ...(isGroup && !isMine && participant ? { participant } : {}),
      };

      await st.sendStickerReact(sock, from, targetKey, st.loadStickers(), count, [350, 900]);
      return;
    }

    return reply(usage);
  },
};
