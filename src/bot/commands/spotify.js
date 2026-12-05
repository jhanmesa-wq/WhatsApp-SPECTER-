const { getQuotedText } = require('../../utils/media');

const SPOTMP3 = 'https://spotmp3.net';
const SPOTSAVER = 'https://spotsaver.net';

const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
  Accept: 'application/json, text/plain, */*',
  Origin: SPOTSAVER,
  Referer: SPOTSAVER + '/',
};

const TRACK_URL = /open\.spotify\.com\/(?:intl-[a-z]+\/)?track\/([A-Za-z0-9]+)/i;

async function getJson(url, body) {
  const res = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: { ...HEADERS, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(45000),
  });
  if (!res.ok) throw new Error(`El servicio respondió HTTP ${res.status}.`);
  return res.json();
}

function fmtDuration(ms) {
  if (ms == null || isNaN(ms)) return null;
  const s = Math.round(Number(ms) / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

async function searchSpotify(query) {
  const data = await getJson(`${SPOTMP3}/api/v1/search?q=${encodeURIComponent(query)}`);
  const tracks = (data && data.sections && data.sections.find((v) => v.type === 'track')?.items) || [];

  return tracks.map((item) => {
    const tid = item.id || (item.url && (item.url.match(/track\/([A-Za-z0-9]+)/) || [])[1]) || null;
    return {
      title: item.title || null,
      artist: item.subtitle || null,
      album: item.album || null,
      duration: fmtDuration(item.duration_ms),
      cover: item.cover || item.image || item.thumbnail || null,
      spotifyUrl: item.url || (tid ? `https://open.spotify.com/track/${tid}` : null),
    };
  });
}

async function downloadSpotify(url) {
  const spotify = await getJson(`${SPOTSAVER}/api/spotify/?url=${encodeURIComponent(url)}`);
  const item = spotify && spotify.items && spotify.items[0];
  if (!item) throw new Error('No encontré la canción en el servicio de descarga.');

  const idData = await getJson(`${SPOTSAVER}/api/get-id/`, { title: item.title, artist: item.artist });
  if (!idData || !idData.videoId) throw new Error('No encontré una fuente de audio para esa canción.');

  const dl = await getJson(`${SPOTSAVER}/api/download/`, {
    videoId: idData.videoId,
    candidateIds: [],
    format: 'mp3',
    title: `${item.title} - ${item.artist}`,
    licenseKey: null,
  });

  const downloadUrl =
    dl.url || dl.download || dl.downloadUrl || dl.audio || (dl.result && (dl.result.url || dl.result.download)) || null;
  if (!downloadUrl) throw new Error('El servicio no devolvió el link de descarga.');

  return {
    title: item.title || null,
    artist: item.artist || null,
    album: item.album || null,
    cover: item.cover || item.image || item.thumbnail || (item.album && (item.album.cover || item.album.image)) || null,
    download: downloadUrl,
  };
}

module.exports = {
  name: 'spotify',
  aliases: ['sf', 'spoti'],
  description: 'Busca una canción de Spotify y envía el audio',

  async run({ sock, msg, from, text, prefix, commandName }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });
    const react = (emoji) => sock.sendMessage(from, { react: { text: emoji, key: msg.key } });

    const input = (text || getQuotedText(msg.message) || '').trim();
    if (!input) {
      return reply(`🎧 *Spotify*\n\nEjemplo:\n${prefix}${commandName} Andrea Bad Bunny\n${prefix}${commandName} https://open.spotify.com/track/xxxx`);
    }

    await react('⏳');

    // En segundo plano para no bloquear la cola de comandos
    (async () => {
      try {
        let track;
        const direct = input.match(TRACK_URL);

        if (direct) {
          track = { spotifyUrl: `https://open.spotify.com/track/${direct[1]}` };
        } else {
          const results = await searchSpotify(input);
          track = results[0];
          if (!track || !track.spotifyUrl) {
            await react('❌');
            return reply('❌ No encontré esa canción.');
          }
        }

        if (track.title) {
          const caption =
`🎧 *${track.title}*
👤 ${track.artist || 'Desconocido'}
💿 ${track.album || 'Desconocido'}
⏱️ ${track.duration || '-'}
🔗 ${track.spotifyUrl}

_Descargando el audio..._`;

          try {
            if (track.cover) await sock.sendMessage(from, { image: { url: track.cover }, caption }, { quoted: msg });
            else await reply(caption);
          } catch {
            await reply(caption);
          }
        }

        const dl = await downloadSpotify(track.spotifyUrl);
        const name = `${dl.artist || ''} - ${dl.title || 'cancion'}`.replace(/[^\w.\- ]/g, '').trim().slice(0, 80);

        await sock.sendMessage(
          from,
          { audio: { url: dl.download }, mimetype: 'audio/mpeg', fileName: `${name || 'cancion'}.mp3` },
          { quoted: msg }
        );
        await react('✅');
      } catch (err) {
        console.error('[SPOTIFY]', err);
        await react('❌');
        await reply(`⚠️ No se pudo obtener la canción:\n${err.message || err}`);
      }
    })();
  },
};
