const { getQuotedText } = require('../../utils/media');

const UA =
  'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';

const URL_REGEX = /https?:\/\/(?:[\w-]+\.)*(?:tiktok\.com|tiktokv\.com|tt\.site)\/[^\s<>"'`]+/i;
const CANONICAL_REGEX = /https?:\/\/(?:www\.|m\.)?tiktok\.com\/@[\w.-]+\/(?:video|photo)\/\d+/i;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = (min, max) => Math.floor(min + Math.random() * (max - min + 1));

function extractTikTokUrl(text = '') {
  const found = String(text).match(URL_REGEX)?.[0];
  return found ? found.replace(/[.,;:!?)\]}>]+$/, '') : null;
}

// Algunas respuestas de la API traen rutas relativas
function absolute(u) {
  if (!u || typeof u !== 'string') return u;
  if (u.startsWith('//')) return 'https:' + u;
  if (u.startsWith('/')) return 'https://www.tikwm.com' + u;
  return u;
}

async function resolveTikTokUrl(url, timeout = 15000) {
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(timeout),
      headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' },
    });

    const direct = res.url?.match(CANONICAL_REGEX)?.[0];
    if (direct) return direct;

    const html = await res.text();
    const fromBody = html.replace(/\\u002F/g, '/').replace(/\\\//g, '/').match(CANONICAL_REGEX)?.[0];
    if (fromBody) return fromBody;

    if (/tiktok\.com/i.test(res.url || '') && res.url !== url) return res.url;
    return null;
  } catch {
    return null;
  }
}

function formatNumber(num = 0) {
  return Number(num || 0).toLocaleString('en-US');
}

async function fetchTikTok(url) {
  // Principal: TikWM
  try {
    const response = await fetch(`https://www.tikwm.com/api/?url=${encodeURIComponent(url)}&hd=1`, {
      headers: { 'User-Agent': UA },
      signal: AbortSignal.timeout(30000),
    });
    const res = await response.json();
    if (res && res.data) return res.data;
  } catch (e) {
    console.error('[TIKTOK] TikWM:', e.message);
  }

  // Respaldo: Siputzx
  try {
    const response = await fetch(`https://api.siputzx.my.id/api/d/tiktok?url=${encodeURIComponent(url)}`, {
      headers: { 'User-Agent': UA },
      signal: AbortSignal.timeout(30000),
    });
    const res = await response.json();

    if (res && res.data) {
      const d = res.data;
      return {
        title: d.title || d.desc,
        play_count: (d.stats && d.stats.playCount) || d.play_count || 0,
        digg_count: (d.stats && d.stats.diggCount) || d.digg_count || d.like_count || 0,
        comment_count: (d.stats && d.stats.commentCount) || d.comment_count || 0,
        share_count: (d.stats && d.stats.shareCount) || d.share_count || 0,
        author: d.author,
        duration: d.duration,
        play: d.video || d.no_watermark || d.play,
        images: d.images || d.photo || d.images_url,
        music: d.music || d.audio || d.music_url || (d.music_info && d.music_info.url),
      };
    }
  } catch (e) {
    console.error('[TIKTOK] Siputzx:', e.message);
  }

  return null;
}

async function getTikTok(url) {
  const data = await fetchTikTok(url);
  if (data) return data;

  const resolved = await resolveTikTokUrl(url);
  if (resolved && resolved !== url) return fetchTikTok(resolved);
  return null;
}

module.exports = {
  name: 'tiktok',
  aliases: ['t', 'tik', 'tok', 'tt', 'ttdl'],
  description: 'Descarga videos, fotos y música de TikTok',

  async run({ sock, msg, from, text, prefix, commandName }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });
    const react = (emoji) => sock.sendMessage(from, { react: { text: emoji, key: msg.key } });

    const input = (text || getQuotedText(msg.message) || '').trim();
    if (!input) {
      return reply(`🎵 Ejemplo:\n${prefix}${commandName} https://www.tiktok.com/@usuario/video/123`);
    }

    const url = extractTikTokUrl(input);
    if (!url) return reply('❌ El link de TikTok no es válido.');

    await react('⏳');

    try {
      const data = await getTikTok(url);
      if (!data) {
        await react('❌');
        return reply('❌ No se pudo obtener la información de TikTok. Intenta de nuevo.');
      }

      const author = data.author || {};
      const nickname = author.nickname || author.name || '-';
      const username = author.unique_id || author.uniqueId || '-';
      const play = data.play_count || (data.stats && data.stats.playCount) || 0;
      const like = data.digg_count || data.like_count || (data.stats && data.stats.diggCount) || 0;
      const comment = data.comment_count || (data.stats && data.stats.commentCount) || 0;
      const share = data.share_count || (data.stats && data.stats.shareCount) || 0;
      const title = data.title || data.desc || '-';
      const audioUrl = absolute(
        data.music || data.audio || data.music_url || (data.music_info && data.music_info.url)
      );

      const caption = (type) =>
`*[ TIKTOK DOWNLOADER ]*

• Nombre: ${nickname}
• Usuario: @${username}
• Tipo: ${type}
• Vistas: ${formatNumber(play)}
• Me gusta: ${formatNumber(like)}
• Comentarios: ${formatNumber(comment)}
• Compartidos: ${formatNumber(share)}

${title}`;

      // ---------- Fotos / slideshow ----------
      let images = data.images || data.image || data.photo || data.images_url;
      if (typeof images === 'string') images = [images];

      if (Array.isArray(images) && images.length) {
        await reply(caption('foto'));

        for (let i = 0; i < Math.min(images.length, 10); i++) {
          await sleep(rand(1500, 3000));
          await sock.sendMessage(from, { image: { url: absolute(images[i]) } }, { quoted: msg });
        }

        if (audioUrl) {
          await sleep(rand(1500, 3000));
          await sock.sendMessage(from, { audio: { url: audioUrl }, mimetype: 'audio/mpeg' }, { quoted: msg });
        }

        return react('✅');
      }

      // ---------- Video ----------
      const videoUrl = absolute(
        data.play || data.video || data.no_watermark || data.play_url || data.video_url
      );

      if (videoUrl) {
        await sock.sendMessage(
          from,
          { video: { url: videoUrl }, mimetype: 'video/mp4', caption: caption('video') },
          { quoted: msg }
        );

        if (audioUrl) {
          await sleep(rand(1500, 3000));
          await sock.sendMessage(from, { audio: { url: audioUrl }, mimetype: 'audio/mpeg' }, { quoted: msg });
        }

        return react('✅');
      }

      await react('❌');
      return reply('❌ No se encontró el contenido de TikTok.');
    } catch (err) {
      console.error('[TIKTOK]', err);
      await react('❌');
      return reply('⚠️ Ocurrió un error al descargar de TikTok.');
    }
  },
};
