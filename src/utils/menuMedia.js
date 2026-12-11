const fs = require('fs');
const path = require('path');
const config = require('../config');
const db = require('../database/db');
const { fetchBuffer } = require('./safeFetch');
const { runFfmpeg, makeTmpDir } = require('./sticker');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let cache = { url: '', media: null };
let inflight = null;
let failed = { url: '', at: 0 };

// Link configurado (acepta también el que se guardó con la versión anterior)
function getMenuMediaUrl() {
  const s = db.get('settings', {});
  return s.menuMediaUrl || s.menuVideoUrl || (config.menuVideo && config.menuVideo.url) || 'https://files.catbox.moe/08wnwl.jpg';
}

function resetMenuMedia() {
  cache = { url: '', media: null };
  inflight = null;
  failed = { url: '', at: 0 };
}

// ¿Es una foto? (se mira el inicio del archivo, no la extensión del link)
function sniffKind(buf) {
  if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8) return 'image'; // JPEG
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image'; // PNG
  if (buf.length > 12 && buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP') return 'image'; // WEBP
  return 'video'; // mp4, webm, gif...
}

// Descarga el link y lo deja listo: foto reducida o video pequeño, corto y sin audio
async function build(url) {
  const cfg = config.menuVideo;
  const raw = await fetchBuffer(url, { maxBytes: cfg.maxInputMb * 1024 * 1024, timeoutMs: 40000 });

  // Si el link es una página web (YouTube, Drive, Instagram...) y no un archivo, se avisa claro
  if (raw.subarray(0, 300).toString('utf8').trimStart().startsWith('<')) {
    throw new Error('El link no es un archivo de foto o video (parece una página web). Usa un link directo.');
  }

  if (sniffKind(raw) === 'image') {
    const sharp = require('sharp');
    const buf = await sharp(raw)
      .rotate()
      .resize({ width: 720, withoutEnlargement: true })
      .jpeg({ quality: 82 })
      .toBuffer();
    return { kind: 'image', buf };
  }

  const dir = makeTmpDir();
  const input = path.join(dir, 'in.bin');
  const output = path.join(dir, 'out.mp4');
  fs.writeFileSync(input, raw);

  try {
    await runFfmpeg(
      [
        '-i', input,
        '-t', String(cfg.maxSeconds),
        '-vf', `scale='min(${cfg.width},iw)':-2,fps=15`,
        '-an',
        '-c:v', 'libx264',
        '-preset', 'veryfast',
        '-crf', '30',
        '-pix_fmt', 'yuv420p',
        '-movflags', '+faststart',
        output,
      ],
      90000
    );
    return { kind: 'video', buf: fs.readFileSync(output) };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// Prepara y guarda en memoria (lanza error si el link no sirve)
async function prepareMenuMedia(url) {
  const media = await build(url);
  cache = { url, media };
  failed = { url: '', at: 0 };
  return media;
}

// Devuelve { kind, buf } listo, o null si no hay, falló, o tarda más de waitMs
async function getMenuMedia(waitMs = 6000) {
  const url = getMenuMediaUrl();
  if (!url) return null;
  if (cache.url === url && cache.media) return cache.media;
  if (failed.url === url && Date.now() - failed.at < 5 * 60 * 1000) return null;

  if (!inflight || inflight.url !== url) {
    const promise = prepareMenuMedia(url)
      .catch((err) => {
        console.error('[MENUMEDIA]', err.message);
        failed = { url, at: Date.now() };
        return null;
      })
      .finally(() => {
        if (inflight && inflight.url === url) inflight = null;
      });
    inflight = { url, promise };
  }

  const current = inflight;
  return Promise.race([current.promise, sleep(waitMs).then(() => null)]);
}

module.exports = { getMenuMediaUrl, prepareMenuMedia, getMenuMedia, resetMenuMedia };
