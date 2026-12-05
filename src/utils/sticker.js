const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const {
  proto,
  downloadContentFromMessage,
  normalizeMessageContent,
  prepareWAMessageMedia,
  generateWAMessageFromContent,
} = require('@whiskeysockets/baileys');
const { getContext } = require('./message');

const MAX_ANIMATED = 900 * 1024; // WhatsApp acepta stickers animados de hasta ~1 MB

// ---------- ffmpeg ----------
let ffmpegBin = null;

function getFfmpeg() {
  if (ffmpegBin) return ffmpegBin;
  try {
    const p = require('ffmpeg-static');
    if (p && fs.existsSync(p)) {
      ffmpegBin = p;
      return p;
    }
  } catch {}
  ffmpegBin = 'ffmpeg'; // el que haya instalado en el sistema
  return ffmpegBin;
}

// Se ejecuta con una lista de argumentos (sin shell), así nada del usuario se interpreta como comando
function runFfmpeg(args, timeoutMs = 90000) {
  return new Promise((resolve, reject) => {
    const child = spawn(getFfmpeg(), ['-y', '-hide_banner', '-loglevel', 'error', ...args], {
      stdio: ['ignore', 'ignore', 'pipe'],
    });

    let err = '';
    child.stderr.on('data', (d) => {
      err += d;
      if (err.length > 4000) err = err.slice(-4000);
    });

    const timer = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {}
      reject(new Error('ffmpeg tardó demasiado.'));
    }, timeoutMs);

    child.on('error', (e) => {
      clearTimeout(timer);
      reject(new Error(e.code === 'ENOENT' ? 'ffmpeg no está instalado en este equipo.' : e.message));
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) return resolve();
      reject(new Error('ffmpeg falló: ' + err.trim().split('\n').slice(-2).join(' ')));
    });
  });
}

function makeTmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'spk-'));
}

// ---------- Detección ----------
function isAnimatedWebp(buffer) {
  if (!buffer || buffer.length < 30) return false;
  try {
    if (buffer.subarray(0, 4).toString() !== 'RIFF' || buffer.subarray(8, 12).toString() !== 'WEBP') return false;
    if (buffer.subarray(12, 16).toString() === 'VP8X' && (buffer[20] & 0x02) !== 0) return true;
    return buffer.indexOf('ANIM') !== -1;
  } catch {
    return false;
  }
}

// ¿Esta versión de Baileys entiende el audio dentro de un sticker?
function soundStickerSupported() {
  try {
    return 'audioMessage' in proto.Message.StickerMessage.prototype;
  } catch {
    return false;
  }
}

// ---------- Foto → sticker ----------
async function imageToWebp(buffer) {
  const sharp = require('sharp');
  return sharp(buffer)
    .rotate()
    .resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .webp({ quality: 85 })
    .toBuffer();
}

// ---------- Video → sticker animado ----------
// Devuelve { buffer, seconds }. Va bajando calidad y duración hasta que pese menos de ~900 KB.
async function videoToWebp(buffer) {
  const dir = makeTmpDir();
  const input = path.join(dir, 'in.mp4');
  const output = path.join(dir, 'out.webp');
  fs.writeFileSync(input, buffer);

  const attempts = [
    { fps: 15, q: 50, dur: 6 },
    { fps: 12, q: 40, dur: 5 },
    { fps: 10, q: 30, dur: 4 },
    { fps: 8, q: 25, dur: 3 },
  ];

  try {
    let best = null;
    for (const a of attempts) {
      fs.rmSync(output, { force: true });
      await runFfmpeg([
        '-i', input,
        '-t', String(a.dur),
        '-vf', `scale=512:512:force_original_aspect_ratio=decrease:flags=lanczos,fps=${a.fps},pad=512:512:-1:-1:color=white@0.0`,
        '-c:v', 'libwebp',
        '-lossless', '0',
        '-quality', String(a.q),
        '-compression_level', '6',
        '-loop', '0',
        '-an',
        output,
      ]);
      const out = fs.readFileSync(output);
      best = { buffer: out, seconds: a.dur };
      if (out.length <= MAX_ANIMATED) break;
    }
    return best;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// ---------- Audio de un video → nota de voz (ogg/opus) ----------
async function extractAudioOpus(buffer, maxSec = 6) {
  const dir = makeTmpDir();
  const input = path.join(dir, 'in.mp4');
  const output = path.join(dir, 'out.ogg');
  fs.writeFileSync(input, buffer);

  try {
    try {
      await runFfmpeg([
        '-i', input,
        '-vn',
        '-t', String(maxSec),
        '-c:a', 'libopus',
        '-b:a', '48k',
        '-ar', '48000',
        '-ac', '1',
        output,
      ]);
    } catch (err) {
      if (/does not contain any stream|matches no streams|Stream map/i.test(err.message)) {
        throw new Error('El video no tiene audio.');
      }
      throw err;
    }
    return fs.readFileSync(output);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// ---------- Datos del pack (nombre y autor) ----------
async function addExif(buffer, packname, author) {
  try {
    const { Image } = require('node-webpmux');

    const json = {
      'sticker-pack-id': crypto.randomBytes(16).toString('hex'),
      'sticker-pack-name': packname,
      'sticker-pack-publisher': author,
      emojis: [''],
    };

    const head = Buffer.from([
      0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57,
      0x07, 0x00, 0x00, 0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00,
    ]);
    const body = Buffer.from(JSON.stringify(json), 'utf8');
    const exif = Buffer.concat([head, body]);
    exif.writeUIntLE(body.length, 14, 4);

    const img = new Image();
    await img.load(buffer);
    img.exif = exif;
    return await img.save(null);
  } catch (err) {
    console.error('[STICKER] No pude agregar los datos del pack:', err.message);
    return buffer;
  }
}

// ---------- Sticker → foto ----------
async function webpToPng(buffer) {
  const sharp = require('sharp');
  return sharp(buffer, { page: 0 }).png().toBuffer();
}

// ---------- Sticker animado → video mp4 (con audio si lo trae) ----------
async function webpToMp4(buffer, audioBuffer = null) {
  const sharp = require('sharp');

  const meta = await sharp(buffer, { animated: true }).metadata();
  const pages = Math.min(meta.pages || 1, 200);
  if (pages < 2) throw new Error('El sticker no es animado.');

  const delays = Array.isArray(meta.delay) ? meta.delay.filter((d) => d > 0) : [];
  const avg = delays.length ? delays.reduce((a, b) => a + b, 0) / delays.length : 100;
  const fps = Math.min(30, Math.max(5, Math.round(1000 / avg)));

  const dir = makeTmpDir();
  const output = path.join(dir, 'out.mp4');

  try {
    // ffmpeg no lee bien los webp animados, así que se sacan los cuadros con sharp
    for (let i = 0; i < pages; i++) {
      await sharp(buffer, { page: i })
        .flatten({ background: '#ffffff' })
        .png()
        .toFile(path.join(dir, `f_${String(i).padStart(4, '0')}.png`));
    }

    const args = ['-framerate', String(fps), '-i', path.join(dir, 'f_%04d.png')];

    if (audioBuffer) {
      const audioPath = path.join(dir, 'audio.ogg');
      fs.writeFileSync(audioPath, audioBuffer);
      args.push('-i', audioPath);
    }

    args.push(
      '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p',
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '24',
      ...(audioBuffer ? ['-c:a', 'aac', '-b:a', '96k'] : ['-an']),
      '-movflags', '+faststart',
      output
    );

    await runFfmpeg(args);
    return fs.readFileSync(output);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// ---------- Descarga de un nodo de media ----------
async function downloadNode(node, type, maxBytes = 25 * 1024 * 1024) {
  const stream = await downloadContentFromMessage(node, type);
  const chunks = [];
  let size = 0;
  for await (const c of stream) {
    size += c.length;
    if (size > maxBytes) throw new Error('El archivo es demasiado grande.');
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}

// Sticker (y su audio embebido, si lo tiene) del mensaje respondido
function getQuotedSticker(msg) {
  const ctx = getContext(msg.message);
  if (!ctx || !ctx.quotedMessage) return { sticker: null, audio: null };
  const q = normalizeMessageContent(ctx.quotedMessage);
  const sticker = q && q.stickerMessage ? q.stickerMessage : null;
  return { sticker, audio: sticker && sticker.audioMessage ? sticker.audioMessage : null };
}

// ---------- Sticker con audio embebido ----------
async function sendSoundSticker(sock, jid, webp, ogg, quoted, animated) {
  const upload = { upload: sock.waUploadToServer };
  const isChannel = String(jid).endsWith('@newsletter');
  const opts = isChannel ? { ...upload, jid } : upload;

  const [sMed, aMed] = await Promise.all([
    prepareWAMessageMedia({ sticker: webp }, opts),
    prepareWAMessageMedia({ audio: ogg, mimetype: 'audio/ogg; codecs=opus', ptt: true }, opts),
  ]);

  const st = sMed.stickerMessage;
  if (!st) throw new Error('No se pudo subir el sticker.');
  if (animated) st.isAnimated = true;
  st.stickerSentTs = Date.now();

  const au = aMed.audioMessage;
  au.mimetype = 'audio/ogg; codecs=opus';
  au.ptt = true;
  st.audioMessage = au;

  const built = generateWAMessageFromContent(
    jid,
    { stickerMessage: st },
    { ...(quoted ? { quoted } : {}), userJid: sock.user.id }
  );
  await sock.relayMessage(jid, built.message, { messageId: built.key.id });
}

module.exports = {
  isAnimatedWebp,
  soundStickerSupported,
  imageToWebp,
  videoToWebp,
  extractAudioOpus,
  addExif,
  webpToPng,
  webpToMp4,
  makeTmpDir,
  runFfmpeg,
  downloadNode,
  getQuotedSticker,
  sendSoundSticker,
};
