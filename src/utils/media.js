const { normalizeMessageContent, downloadMediaMessage } = require('@whiskeysockets/baileys');
const pino = require('pino');
const { getContextInfo } = require('./viewonce');

const logger = pino({ level: 'silent' });
const MEDIA_TYPES = ['imageMessage', 'videoMessage', 'audioMessage', 'stickerMessage'];

function pickMedia(message) {
  if (!message) return null;
  const content = normalizeMessageContent(message);
  if (!content) return null;
  for (const type of MEDIA_TYPES) {
    if (content[type]) return { type, media: content[type] };
  }
  return null;
}

// Descarga el media del propio mensaje o, si no trae, del mensaje citado
async function getMedia(sock, msg) {
  let found = pickMedia(msg.message);
  let key = msg.key;

  if (!found) {
    const ctx = getContextInfo(msg.message);
    if (ctx && ctx.quotedMessage) {
      found = pickMedia(ctx.quotedMessage);
      key = {
        remoteJid: msg.key.remoteJid,
        id: ctx.stanzaId || '',
        participant: ctx.participant,
        fromMe: false,
      };
    }
  }

  if (!found) return null;

  const synthetic = { key, message: { [found.type]: found.media } };
  const buffer = await downloadMediaMessage(
    synthetic,
    'buffer',
    {},
    { logger, reuploadRequest: sock.updateMediaMessage }
  );

  if (!buffer || !buffer.length) throw new Error('No se pudo descargar el archivo.');

  return {
    type: found.type,
    mime: found.media.mimetype || '',
    caption: found.media.caption || '',
    buffer,
  };
}

// Texto del mensaje citado (si el mensaje citado es solo texto)
function getQuotedText(message) {
  const ctx = getContextInfo(message);
  if (!ctx || !ctx.quotedMessage) return '';
  const q = normalizeMessageContent(ctx.quotedMessage);
  if (!q) return '';
  return q.conversation || (q.extendedTextMessage && q.extendedTextMessage.text) || '';
}

module.exports = { getMedia, getQuotedText, pickMedia };
