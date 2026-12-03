const { PassThrough } = require('stream');
const {
  proto,
  generateWAMessageContent,
  generateWAMessageFromContent,
} = require('@whiskeysockets/baileys');
const { getMedia, getQuotedText } = require('../../utils/media');

const pending = new Map();
const TTL = 5 * 60 * 1000;

const colorMap = {
  azul: '#34B7F1',
  verde: '#25D366',
  amarillo: '#FFD700',
  naranja: '#FF8C00',
  rojo: '#FF3B30',
  morado: '#9C27B0',
  gris: '#9E9E9E',
  negro: '#000000',
  blanco: '#FFFFFF',
  cian: '#00BCD4',
};

// ¿Esta versión de Baileys entiende los estados de grupo?
function isSupported() {
  try {
    return 'groupStatusMessageV2' in proto.Message.prototype;
  } catch {
    return false;
  }
}

// Convierte cualquier audio a nota de voz (ogg/opus)
function toVN(buffer) {
  return new Promise((resolve, reject) => {
    const ffmpeg = require('fluent-ffmpeg');
    try {
      const ffmpegPath = require('ffmpeg-static');
      if (ffmpegPath) ffmpeg.setFfmpegPath(ffmpegPath);
    } catch {}

    const input = new PassThrough();
    const output = new PassThrough();
    const chunks = [];
    input.end(buffer);

    ffmpeg(input)
      .noVideo()
      .audioCodec('libopus')
      .format('ogg')
      .on('error', reject)
      .on('end', () => resolve(Buffer.concat(chunks)))
      .pipe(output);

    output.on('data', (c) => chunks.push(c));
  });
}

async function resolveTarget(sock, target, pend) {
  if (/chat\.whatsapp\.com\//i.test(target)) {
    const code = target.split('chat.whatsapp.com/')[1].split(/[?#\s]/)[0];
    const info = await sock.groupGetInviteInfo(code);
    return info.id;
  }
  if (/@g\.us$/.test(target)) return target;
  if (/^\d{1,3}$/.test(target)) {
    // Número corto = posición en la lista
    if (!pend) return null;
    return pend.groups[Number(target) - 1] || null;
  }
  if (/^\d+$/.test(target)) return target + '@g.us';
  return target;
}

async function enviarEstadoGrupo(sock, jid, payload) {
  const { type, caption, color, buffer } = payload;

  let content;
  let backgroundColor;

  if (type === 'imageMessage') {
    content = { image: buffer, caption: caption || '' };
  } else if (type === 'videoMessage') {
    content = { video: buffer, caption: caption || '' };
  } else if (type === 'audioMessage') {
    const vn = await toVN(buffer);
    content = { audio: vn, ptt: true, mimetype: 'audio/ogg; codecs=opus' };
  } else if (type === 'stickerMessage') {
    content = { sticker: buffer };
  } else {
    const colors = Object.values(colorMap);
    backgroundColor =
      (color && colorMap[color.toLowerCase()]) ||
      colors[Math.floor(Math.random() * colors.length)];
    content = { text: caption };
  }

  // Sube y cifra el contenido
  const waMsg = await generateWAMessageContent(content, {
    upload: sock.waUploadToServer,
    ...(backgroundColor ? { backgroundColor } : {}),
  });

  // Lo envuelve como estado de grupo
  const statusMsg = generateWAMessageFromContent(
    jid,
    { groupStatusMessageV2: { message: waMsg } },
    { userJid: sock.user.id }
  );

  // Agrega la información de estado al mensaje interno
  const inner = statusMsg.message.groupStatusMessageV2.message;
  const firstKey = Object.keys(inner).find((k) => k !== 'messageContextInfo');
  if (firstKey && inner[firstKey]) {
    inner[firstKey].contextInfo = {
      ...(inner[firstKey].contextInfo || {}),
      statusSourceType: 4,
      statusAttributions: [{ type: 10 }],
      statusAudienceMetadata: { audienceType: 1 },
    };
  }

  await sock.relayMessage(jid, statusMsg.message, { messageId: statusMsg.key.id });
}

module.exports = {
  name: 'estado',
  aliases: ['swgc', 'estadogrupo'],
  description: 'Sube un estado a un grupo (texto, foto, video, audio o sticker)',
  ownerOnly: true,

  async run({ sock, msg, from, text, prefix, commandName, senderNumber }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });

    for (const [k, v] of pending) if (Date.now() - v.ts > TTL) pending.delete(k);

    if (!isSupported()) {
      return reply(
        '⚠️ Tu versión de Baileys no soporta estados de grupo (groupStatusMessageV2). Necesitas una versión más nueva de la librería para usar este comando.'
      );
    }

    // Separar: texto | color | grupo
    const parts = (text || '').split('|').map((v) => v.trim()).filter(Boolean);
    let teks = '';
    let color = '';
    let target = '';

    for (const v of parts) {
      if (/chat\.whatsapp\.com\//i.test(v) || /@g\.us$/.test(v) || /^\d+$/.test(v)) target = v;
      else if (!teks) teks = v;
      else if (!color) color = v;
    }

    // Contenido: media del mensaje o citado, o texto
    let media = null;
    try {
      media = await getMedia(sock, msg);
    } catch (err) {
      return reply(`❌ No pude descargar el archivo:\n${err.message}`);
    }

    const caption = (media && media.caption) || teks || getQuotedText(msg.message) || '';
    const hasContent = Boolean(media || caption);

    // ---------- Ya eligió el grupo ----------
    if (target) {
      const pend = pending.get(senderNumber);

      let jid;
      try {
        jid = await resolveTarget(sock, target, pend);
      } catch {
        return reply('❌ Link de grupo inválido o el bot no está en ese grupo.');
      }
      if (!jid) return reply(`⌛ La lista expiró, repite desde ${prefix}${commandName}`);

      let payload = pend && pend.payload;
      if (hasContent) {
        payload = {
          type: media ? media.type : 'text',
          buffer: media ? media.buffer : null,
          caption,
          color,
        };
      }

      if (!payload) return reply(`⌛ El contenido expiró, repite desde ${prefix}${commandName}`);

      try {
        await enviarEstadoGrupo(sock, jid, payload);
        pending.delete(senderNumber);
        return reply(`✅ ¡Estado subido con éxito!\n*ID del grupo:* ${jid}`);
      } catch (err) {
        console.error('[ESTADO]', err);
        return reply(`❌ No se pudo subir el estado:\n${err.message || err}`);
      }
    }

    // ---------- Todavía no eligió grupo ----------
    if (!hasContent) {
      return reply(
`📢 *Estado de grupo*

Texto:
${prefix}${commandName} hola
${prefix}${commandName} hola | rojo

Foto, video, audio o sticker: respóndelo con
${prefix}${commandName}

Colores: ${Object.keys(colorMap).join(', ')}

También puedes ir directo:
${prefix}${commandName} hola | rojo | https://chat.whatsapp.com/xxxx`
      );
    }

    const groups = Object.values(await sock.groupFetchAllParticipating().catch(() => ({})));
    if (!groups.length) return reply('❌ El bot no está en ningún grupo.');

    pending.set(senderNumber, {
      payload: {
        type: media ? media.type : 'text',
        buffer: media ? media.buffer : null,
        caption,
        color,
      },
      groups: groups.map((g) => g.id),
      ts: Date.now(),
    });

    const list = groups
      .map((g, i) => `${i + 1}. ${g.subject || g.id} (${(g.participants || []).length})`)
      .join('\n');

    await reply(
`📢 *Elige el grupo* (responde con el número):

${list}

Ejemplo: ${prefix}${commandName} 1

⌛ Tienes 5 minutos.`
    );
  },
};
