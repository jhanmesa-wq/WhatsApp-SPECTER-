const { search } = require('./ytsearch');
const { extractVideoId, getDownload } = require('./youtube');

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

async function sendYoutube(sock, from, msg, video, kind, config) {
  const format = kind === 'audio' ? 'mp3' : config.youtube.videoQuality;
  const result = await getDownload(video.videoId, format);
  const safeName = String(video.title || 'youtube').replace(/[^\w.\- ]/g, '').trim().slice(0, 80) || 'youtube';

  if (kind === 'audio') {
    await sock.sendMessage(
      from,
      { audio: { url: result.url }, mimetype: 'audio/mpeg', fileName: `${safeName}.mp3` },
      { quoted: msg }
    );
  } else {
    await sock.sendMessage(
      from,
      { video: { url: result.url }, mimetype: 'video/mp4', caption: `🎬 ${video.title}` },
      { quoted: msg }
    );
  }
}

module.exports = { resolveVideo, checkLength, sendYoutube };
