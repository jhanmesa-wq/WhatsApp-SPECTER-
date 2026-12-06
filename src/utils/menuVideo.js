const fs = require('fs');
const path = require('path');
const config = require('../config');
const db = require('../database/db');
const { fetchBuffer } = require('./safeFetch');
const { runFfmpeg, makeTmpDir } = require('./sticker');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let cache = { url: '', buf: null };
let inflight = null;
let failed = { url: '', at: 0 };

function getMenuVideoUrl() {
  return db.get('settings', {}).menuVideoUrl || config.menuVideo.url || '';
}

function resetMenuVideo() {
  cache = { url: '', buf: null };
  inflight = null;
  failed = { url: '', at: 0 };
}

// Descarga el video del link y lo deja pequeño: ancho reducido, sin audio y corto
async function build(url) {
  const cfg = config.menuVideo;
  const raw = await fetchBuffer(url, { maxBytes: cfg.maxInputMb * 1024 * 1024, timeoutMs: 40000 });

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
    return fs.readFileSync(output);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// Prepara el video y lo guarda en memoria (lanza error si el link no sirve)
async function prepareMenuVideo(url) {
  const buf = await build(url);
  cache = { url, buf };
  failed = { url: '', at: 0 };
  return buf;
}

// Devuelve el video listo, o null si no hay, falló, o tarda más de waitMs
async function getMenuVideo(waitMs = 12000) {
  const url = getMenuVideoUrl();
  if (!url) return null;
  if (cache.url === url && cache.buf) return cache.buf;
  if (failed.url === url && Date.now() - failed.at < 5 * 60 * 1000) return null;

  if (!inflight || inflight.url !== url) {
    const promise = prepareMenuVideo(url)
      .catch((err) => {
        console.error('[MENUVIDEO]', err.message);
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

module.exports = { getMenuVideoUrl, prepareMenuVideo, getMenuVideo, resetMenuVideo };
