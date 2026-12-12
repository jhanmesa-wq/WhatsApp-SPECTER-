
const fs = require('fs');
const path = require('path');
const { search } = require('./ytsearch');
const { extractVideoId, getDownload } = require('./youtube');
const vidssave = require('./vidssave');
const { downloadToFile } = require('./safeFetch');
const { makeTmpDir } = require('./sticker');

// Datos de un video a partir de un link o ID de 11 caracteres
async function resolveVideo(input) {
  const raw = String(input || '').trim();
  const id = extractVideoId(raw) || (/^[\w-]{11}$/.test(raw) ? raw : null);
  if (!id) throw new Error('Link de YouTube no válido.');

  const list = await search(id);
  const video = list.find((v) => v.videoId === id);
  if (!video) throw new Error('No pude obtener la información de ese video.');
  return video;
}

function checkLength(video, config) {
  const max = config.youtube.maxMinutes;
  if (!video.seconds) throw new Error('Ese video es una transmisión en vivo o no tiene duración.');
  if (video.seconds > max * 60) throw new Error(`El video dura demasiado (máximo ${max} minutos).`);
}

// Proveedores de descarga, en orden. Cada uno devuelve el link y las cabeceras que exige.
function providers(video, kind, config) {
  const maxBytes = (config.youtube.maxFileMb || 64) * 1024 * 1024;
  const quality = Number(config.youtube.videoQuality) || 360;
  const watchUrl = video.url || `https://www.youtube.com/watch?v=${video.videoId}`;
  const api = config.ytdl;

  const list = [];

  // 1) Tu propio servicio de descargas (si está configurado)
  if (api && api.url && api.key) {
    list.push({
      name: 'API propia',
      async get() {
        const q = new URLSearchParams({ url: watchUrl, type: kind, quality: String(quality) });
        return {
          url: `${api.url}/download?${q}`,
          headers: { 'X-Api-Key': api.key },
          timeoutMs: api.timeoutMs,
        };
      },
    });
  }

  // 2) y 3) Servicios externos de respaldo
  list.push(
    {
      name: 'VidsSave',
      async get() {
        const r = await vidssave.getLink(watchUrl, kind, quality, maxBytes);
        return { url: r.url, headers: vidssave.DOWNLOAD_HEADERS };
      },
    },
    {
      name: 'SaveNow',
      async get() {
        const r = await getDownload(video.videoId, kind === 'audio' ? 'mp3' : String(quality));
        return { url: r.url, headers: { Referer: 'https://en.loader.to/' } };
      },
    }
  );

  return list;
}

// Etiqueta el error con el paso en el que ocurrió
async function stage(label, fn) {
  try {
    return await fn();
  } catch (e) {
    throw new Error(`${label}: ${e.message}`);
  }
}

// Descarga el archivo (con las cabeceras correctas) y lo envía. Prueba un proveedor tras otro.
async function sendYoutube(sock, from, msg, video, kind, config) {
  const maxBytes = (config.youtube.maxFileMb || 64) * 1024 * 1024;
  const safeName = String(video.title || 'youtube').replace(/[^\w.\- ]/g, '').trim().slice(0, 80) || 'youtube';
  const errors = [];

  for (const provider of providers(video, kind, config)) {
    const dir = makeTmpDir();
    const file = path.join(dir, kind === 'audio' ? 'audio.mp3' : 'video.mp4');

    try {
      const link = await stage('al pedir el link', () => provider.get());

      await stage('al bajar el archivo', () =>
        downloadToFile(link.url, file, { maxBytes, headers: link.headers, timeoutMs: link.timeoutMs })
      );

      await stage('al enviar a WhatsApp', () =>
        kind === 'audio'
          ? sock.sendMessage(
              from,
              { audio: { url: file }, mimetype: 'audio/mpeg', fileName: `${safeName}.mp3` },
              { quoted: msg }
            )
          : sock.sendMessage(
              from,
              { video: { url: file }, mimetype: 'video/mp4', caption: `🎬 ${video.title}` },
              { quoted: msg }
            )
      );

      return provider.name;
    } catch (err) {
      console.error(`[YT] ${provider.name} falló:`, err.message);
      errors.push(`${provider.name} → ${err.message}`);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  throw new Error(`No se pudo descargar.\n${errors.join('\n')}`);
}

module.exports = { resolveVideo, checkLength, sendYoutube };
