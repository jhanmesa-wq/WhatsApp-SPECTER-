const fs = require('fs');
const path = require('path');
const { normalizeMessageContent, downloadMediaMessage } = require('@whiskeysockets/baileys');
const pino = require('pino');
const config = require('../../config')
const { getGroup, isOwnerNumber, jidToNumber } = require('../utils/helpers');
const { getSenderJid, getRawSender, ensureSenderKnown, unwrapGroupStatus } = require('../utils/message');
const { getMeta, isAdminOf, isBotAdmin } = require('../utils/groups');
const { putTemp, dropTemp } = require('../utils/tempserve');
const { isWarm } = require('../utils/viewonce');
const { runFfmpeg, makeTmpDir } = require('../utils/sticker');

const logger = pino({ level: 'silent' });

const API = 'https://apiii-xrina.my.id/tools/cek-nsfw';
const MAX_PENDING = 8;
// Etiquetas que significan "contenido normal" (evita falsos positivos como "Non-Porn")
const SAFE = /\b(neutral|safe|normal|sfw|non[- ]?porn|not[- ]?nsfw)\b/;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = (min, max) => Math.floor(min + Math.random() * (max - min + 1));
const strip = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const toNum = (v) => (v && typeof v.toNumber === 'function' ? v.toNumber() : Number(v) || 0);

const rate = new Map();     // grupo -> marcas de tiempo
const warned = new Map();   // numero -> última advertencia
let chain = Promise.resolve();
let pending = 0;

function overRate(group) {
  const now = Date.now();
  const list = (rate.get(group) || []).filter((t) => now - t < 60 * 1000);
  const over = list.length >= config.nsfw.maxPerMinute;
  if (!over) list.push(now);
  rate.set(group, list);
  return over;
}

// Cola de una en una: nunca se analizan varios archivos a la vez
function enqueue(task) {
  if (pending >= MAX_PENDING) return;
  pending += 1;
  chain = chain
    .then(task)
    .catch((e) => console.error('[ANTIXXX]', e.message))
    .then(() => {
      pending -= 1;
    });
}

// ---------- Fotogramas que se analizan ----------

// Reduce la imagen y le quita los metadatos (ubicación, fecha, etc.)
async function shrink(buffer) {
  const sharp = require('sharp');
  return sharp(buffer)
    .rotate()
    .resize(640, 640, { fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 70 })
    .toBuffer();
}

async function stickerFrames(buffer) {
  const sharp = require('sharp');
  const meta = await sharp(buffer, { animated: true }).metadata();
  const pages = meta.pages || 1;
  const picks = pages > 1 ? [0, Math.floor(pages / 2)] : [0];

  const out = [];
  for (const page of picks) {
    out.push(
      await sharp(buffer, { page })
        .flatten({ background: '#ffffff' })
        .resize(640, 640, { fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 70 })
        .toBuffer()
    );
  }
  return out;
}

async function videoFrames(buffer, seconds) {
  const dir = makeTmpDir();
  const input = path.join(dir, 'in.bin');
  fs.writeFileSync(input, buffer);

  const dur = seconds > 0 ? seconds : 5;
  const times = [...new Set([Math.min(1, dur * 0.2), dur * 0.5, Math.max(0, dur - 1)].map((t) => t.toFixed(2)))].slice(
    0,
    config.nsfw.videoFrames
  );

  const out = [];
  try {
    for (let i = 0; i < times.length; i++) {
      const file = path.join(dir, `f${i}.jpg`);
      try {
        await runFfmpeg(['-ss', times[i], '-i', input, '-frames:v', '1', '-vf', 'scale=640:-2', '-q:v', '5', file], 30000);
        if (fs.existsSync(file)) out.push(fs.readFileSync(file));
      } catch {
        // si un fotograma falla, se sigue con los demás
      }
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  return out;
}

async function framesFor(kind, buffer, seconds) {
  if (kind === 'sticker') return stickerFrames(buffer);
  if (kind === 'video') return videoFrames(buffer, seconds);
  return [await shrink(buffer)];
}

// ---------- Servicio de detección ----------

// Acepta las claves en inglés y también las traducidas
async function classify(imageUrl) {
  const api = new URL(API);
  api.searchParams.set('image', imageUrl);

  const res = await fetch(api, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`El servicio respondió HTTP ${res.status}.`);

  const json = await res.json().catch(() => null);
  if (!json) return null;

  const ok = json.status ?? json.estado;
  const data = json.data ?? json.datos;
  if (ok !== true || !data) return null;

  return {
    label: data.labelName ?? data.nombreEtiqueta ?? '',
    confidence: Number(data.confidence ?? data.confianza ?? 0),
  };
}

function isAdult(result) {
  if (!result || !result.label) return false;
  const label = strip(result.label);
  if (SAFE.test(label)) return false;
  return result.confidence >= config.nsfw.minConfidence && config.nsfw.labels.test(label);
}

// Qué tipo de archivo es (o null si no se revisa)
function mediaKind(content) {
  if (!content) return null;
  if (content.imageMessage) return { kind: 'image', node: content.imageMessage };
  if (content.stickerMessage && !content.stickerMessage.isAvatar) return { kind: 'sticker', node: content.stickerMessage };
  if (content.videoMessage) return { kind: 'video', node: content.videoMessage };
  return null;
}

const KIND_NAME = { image: 'imagen', sticker: 'sticker', video: 'video' };

async function scan(sock, msg, from, rawSender, kind, node) {
  const cfg = config.nsfw;
  const base = String(config.publicUrl || '').replace(/\/+$/, '');
  if (!base) return;

  // Los estados de grupo traen el mensaje envuelto: se desenvuelve para poder descargarlo
  const synthetic = { key: msg.key, message: unwrapGroupStatus(msg.message) };
  const buffer = await downloadMediaMessage(synthetic, 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage });
  if (!buffer || !buffer.length) return;
  if (buffer.length > (kind === 'video' ? cfg.maxVideoBytes : cfg.maxBytes)) return;

  const frames = await framesFor(kind, buffer, toNum(node.seconds)).catch((e) => {
    console.error('[ANTIXXX] No pude preparar el archivo:', e.message);
    return [];
  });
  if (!frames.length) return;

  let hit = null;
  for (const frame of frames) {
    await sleep(rand(300, 900));

    const token = putTemp(frame, 'image/jpeg', 90 * 1000);
    let result;
    try {
      result = await classify(`${base}/n/${token}`);
    } finally {
      dropTemp(token);
    }

    if (cfg.debug && result) {
      console.log(`[ANTIXXX] ${kind}: etiqueta "${result.label}" (${Math.round(result.confidence * 100)}%)`);
    }

    if (isAdult(result)) {
      hit = result;
      break;
    }
  }

  if (!hit) return;

  console.log(`[ANTIXXX] ${kind} eliminado en ${from} (${hit.label}, ${Math.round(hit.confidence * 100)}%)`);

  try {
    await sock.sendMessage(from, { delete: msg.key });
  } catch (err) {
    console.error('[ANTIXXX] No pude borrar el mensaje:', err.message);
    return;
  }

  // Una sola advertencia cada 30 segundos por persona (si sube varios, no se llena el chat)
  const num = jidToNumber(rawSender);
  if (Date.now() - (warned.get(num) || 0) < 30 * 1000) return;
  warned.set(num, Date.now());
  if (warned.size > 500) {
    for (const [k, t] of warned) if (Date.now() - t > 60 * 1000) warned.delete(k);
  }

  await sleep(rand(800, 1600));
  await sock
    .sendMessage(from, {
      text: `🔞 *ANTI-XXX*\n\n@${num}, eliminé tu ${KIND_NAME[kind]} porque parece contener contenido no permitido (detección automática).\nSi fue un error, avisa a un admin.`,
      mentions: [rawSender],
    })
    .catch(() => {});
}

// Se llama con cada mensaje. Solo actúa en grupos con antixxx activado y si el bot es admin.
async function checkNsfw(sock, msg) {
  if (!msg || !msg.message || !msg.key || msg.key.fromMe) return;

  const from = msg.key.remoteJid;
  if (!from || !from.endsWith('@g.us')) return;
  if (!getGroup(from).antinsfw) return;
  if (!isWarm()) return; // tras cada reinicio espera unos minutos antes de bajar archivos

  const found = mediaKind(normalizeMessageContent(unwrapGroupStatus(msg.message)));
  if (!found) return;

  const ts = Number(msg.messageTimestamp) || 0;
  if (ts && Math.floor(Date.now() / 1000) - ts > 30) return;

  const { kind, node } = found;

  // Se descartan los archivos demasiado pesados o largos antes de bajarlos
  const declared = toNum(node.fileLength);
  if (declared > (kind === 'video' ? config.nsfw.maxVideoBytes : config.nsfw.maxBytes)) return;
  if (kind === 'video' && toNum(node.seconds) > config.nsfw.maxVideoSeconds) return;

  if (overRate(from)) return;

  await ensureSenderKnown(sock, msg);
  const senderJid = getSenderJid(sock, msg);
  const rawSender = getRawSender(sock, msg);
  if (isOwnerNumber(jidToNumber(senderJid))) return;

  let meta;
  try {
    meta = await getMeta(sock, from);
  } catch {
    return;
  }

  // Si el bot no es admin no puede borrar nada: no se analiza ni se envía nada
  if (!isBotAdmin(meta, sock)) return;
  // Los admins del grupo no se analizan
  if (isAdminOf(meta, [rawSender, senderJid])) return;

  enqueue(() => scan(sock, msg, from, rawSender, kind, node));
}

module.exports = { checkNsfw };
