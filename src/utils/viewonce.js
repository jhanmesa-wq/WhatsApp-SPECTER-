const {
  normalizeMessageContent,
  downloadMediaMessage,
} = require('@whiskeysockets/baileys');
const pino = require('pino');

const logger = pino({ level: 'silent' });

const TTL = 30 * 60 * 1000;          // 30 minutos en memoria
const MAX_ENTRIES = 100;              // máximo de mensajes guardados
const MAX_SIZE = 30 * 1024 * 1024;    // 30 MB por archivo

const MEDIA_TYPES = ['imageMessage', 'videoMessage', 'audioMessage'];
const VIEW_ONCE_WRAPPERS = [
  'viewOnceMessage',
  'viewOnceMessageV2',
  'viewOnceMessageV2Extension',
];
const TRANSPARENT_WRAPPERS = [
  'ephemeralMessage',
  'deviceSentMessage',
  'documentWithCaptionMessage',
];

const cache = new Map();

function prune() {
  const now = Date.now();
  for (const [id, entry] of cache.entries()) {
    if (now - entry.time > TTL) cache.delete(id);
  }
  while (cache.size > MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    cache.delete(oldest);
  }
}

// Busca un mensaje de "ver una vez" dentro de cualquier envoltorio
function findViewOnce(message) {
  if (!message || typeof message !== 'object') return null;

  let m = message;
  let wrapped = false;

  for (let i = 0; i < 6 && m; i++) {
    const vo = VIEW_ONCE_WRAPPERS.find((k) => m[k] && m[k].message);
    if (vo) {
      wrapped = true;
      m = m[vo].message;
      continue;
    }
    const other = TRANSPARENT_WRAPPERS.find((k) => m[k] && m[k].message);
    if (other) {
      m = m[other].message;
      continue;
    }
    break;
  }

  if (!m) return null;

  for (const type of MEDIA_TYPES) {
    if (m[type] && (wrapped || m[type].viewOnce === true)) {
      return { type, media: m[type] };
    }
  }
  return null;
}

// Saca el contextInfo (donde viene el mensaje citado) de cualquier tipo de mensaje
function getContextInfo(message) {
  const content = normalizeMessageContent(message);
  if (!content) return null;
  for (const value of Object.values(content)) {
    if (value && typeof value === 'object' && value.contextInfo) {
      return value.contextInfo;
    }
  }
  return null;
}

// Se llama con CADA mensaje entrante. Si es "ver una vez", lo descarga y lo guarda.
async function cacheViewOnce(sock, msg) {
  try {
    const id = msg && msg.key && msg.key.id;
    if (!id || !msg.message) return;

    const found = findViewOnce(msg.message);
    if (!found) return;

    const buffer = await downloadMediaMessage(
      msg,
      'buffer',
      {},
      { logger, reuploadRequest: sock.updateMediaMessage }
    );

    if (!buffer || !buffer.length || buffer.length > MAX_SIZE) return;

    cache.set(id, {
      time: Date.now(),
      chat: msg.key.remoteJid,
      type: found.type,
      buffer,
      mimetype: found.media.mimetype,
      caption: found.media.caption || '',
      ptt: Boolean(found.media.ptt),
    });
    prune();
  } catch (err) {
    console.error('[VIEWONCE] No se pudo guardar el mensaje:', err.message);
  }
}

function getCached(id) {
  prune();
  return cache.get(id) || null;
}

// Plan B: intenta descargar directo del mensaje citado (solo si trae las llaves de descarga)
async function downloadFromQuoted(sock, contextInfo) {
  if (!contextInfo || !contextInfo.quotedMessage) return null;

  const found = findViewOnce(contextInfo.quotedMessage);
  if (!found || !found.media.mediaKey) return null;

  const synthetic = {
    key: {
      remoteJid: contextInfo.remoteJid || '',
      id: contextInfo.stanzaId || '',
      participant: contextInfo.participant,
    },
    message: { [found.type]: found.media },
  };

  const buffer = await downloadMediaMessage(
    synthetic,
    'buffer',
    {},
    { logger, reuploadRequest: sock.updateMediaMessage }
  );

  if (!buffer || !buffer.length) return null;

  return {
    type: found.type,
    buffer,
    mimetype: found.media.mimetype,
    caption: found.media.caption || '',
    ptt: Boolean(found.media.ptt),
  };
}

module.exports = {
  findViewOnce,
  getContextInfo,
  cacheViewOnce,
  getCached,
  downloadFromQuoted,
};
