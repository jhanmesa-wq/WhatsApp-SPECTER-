const {
  normalizeMessageContent,
  downloadMediaMessage,
} = require('@whiskeysockets/baileys');
const pino = require('pino');
const config = require('../config');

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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = (min, max) => Math.floor(min + Math.random() * (max - min + 1));

const cache = new Map();

// ---------- Calentamiento ----------
// Se marca una sola vez por ejecución del programa (cuando el bot conecta por primera vez).
// Las reconexiones normales NO reinician el contador.
let warmupStartedAt = 0;

function startWarmup() {
  if (warmupStartedAt) return;
  warmupStartedAt = Date.now();
  const min = Math.round(config.warmup.viewOnceMs / 60000);
  console.log(`🌡️ Calentamiento iniciado: no se guardará media de "ver una vez" durante ${min} minutos.`);
}

function isWarm() {
  if (!warmupStartedAt) return false;
  return Date.now() - warmupStartedAt >= config.warmup.viewOnceMs;
}

function warmupRemainingMs() {
  if (!warmupStartedAt) return config.warmup.viewOnceMs;
  return Math.max(0, config.warmup.viewOnceMs - (Date.now() - warmupStartedAt));
}

let warmLogged = false;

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

// Se llama con CADA mensaje entrante. Si es "ver una vez", lo descarga y lo guarda,
// pero solo después del calentamiento y con una pausa aleatoria.
async function cacheViewOnce(sock, msg) {
  try {
    const id = msg && msg.key && msg.key.id;
    if (!id || !msg.message) return;
    if (msg.key.fromMe) return;

    const found = findViewOnce(msg.message);
    if (!found) return;

    // Durante el calentamiento no se descarga nada
    if (!isWarm()) {
      const mins = Math.ceil(warmupRemainingMs() / 60000);
      console.log(`⏳ "Ver una vez" recibido en calentamiento (faltan ~${mins} min). No se guarda.`);
      return;
    }

    if (!warmLogged) {
      warmLogged = true;
      console.log('✅ Calentamiento terminado: ya se guardan los mensajes de "ver una vez".');
    }

    // Ignora mensajes viejos (historial al reconectar)
    const ts = Number(msg.messageTimestamp) || 0;
    if (ts && Math.floor(Date.now() / 1000) - ts > 120) return;

    // Pausa aleatoria: un cliente real no descarga al milisegundo
    await sleep(rand(config.warmup.viewOnceJitter[0], config.warmup.viewOnceJitter[1]));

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
  startWarmup,
  isWarm,
  warmupRemainingMs,
};
