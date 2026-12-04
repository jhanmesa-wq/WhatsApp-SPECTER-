const { assertPublicUrl } = require('../../utils/safeFetch');
const { getQuotedText } = require('../../utils/media');

const ENDPOINT = 'https://api.nexray.web.id/api/downloader/facebook';
const COOLDOWN_MS = 10 * 1000;

const busy = new Set();
const last = new Map();

// Solo acepta links de Facebook de verdad (no cualquier texto que "contenga" facebook.com)
function parseFacebookUrl(raw) {
  let u;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;

  const h = u.hostname.toLowerCase();
  const ok =
    h === 'facebook.com' || h.endsWith('.facebook.com') ||
    h === 'fb.com' || h.endsWith('.fb.com') ||
    h === 'fb.watch' || h.endsWith('.fb.watch');

  return ok ? u.toString() : null;
}

// Consulta el servicio y devuelve { title, medias: [{ quality, url }] } o null
async function fetchFacebook(url) {
  const api = new URL(ENDPOINT);
  api.searchParams.set('url', url);

  const res = await fetch(api, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36' },
    signal: AbortSignal.timeout(45000),
  });
  if (!res.ok) return null;

  const body = await res.json().catch(() => null);
  if (!body || body.status !== true || !body.result) return null;

  const r = body.result;
  const medias = [];
  for (const [field, quality] of [['video_hd', 'HD'], ['video_sd', 'SD']]) {
    if (typeof r[field] === 'string' && r[field]) medias.push({ quality, url: r[field] });
  }

  return { title: typeof r.title === 'string' ? r.title : '', medias };
}

module.exports = {
  name: 'facebook',
  aliases: ['fb', 'fbdown', 'fbdl', 'facebookdl'],
  description: 'Descarga videos de Facebook',

  async run({ sock, msg, from, text, senderNumber, prefix, commandName }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });
    const react = (emoji) => sock.sendMessage(from, { react: { text: emoji, key: msg.key } });

    const input = (text || getQuotedText(msg.message) || '').trim();
    if (!input) {
      return reply(
`⚠️ *CÓMO USAR*

- \`${prefix}${commandName} <link>\`

*Ejemplo:*
- \`${prefix}${commandName} https://www.facebook.com/watch?v=xxx\``
      );
    }

    // Saca el link del texto y le quita la puntuación del final
    const found = (input.match(/https?:\/\/\S+/i) || [])[0];
    const url = found ? parseFacebookUrl(found.replace(/[.,;:!?)\]}>]+$/, '')) : null;
    if (!url) return reply('❌ Link no válido. Usa un link de Facebook.');

    if (busy.has(senderNumber)) return reply('⏳ Tu descarga anterior sigue en proceso, espera un momento.');
    const wait = COOLDOWN_MS - (Date.now() - (last.get(senderNumber) || 0));
    if (wait > 0) return reply(`⏳ Espera ${Math.ceil(wait / 1000)} segundos antes de pedir otro video.`);

    busy.add(senderNumber);
    last.set(senderNumber, Date.now());
    await react('⏳');

    // En segundo plano para no bloquear la cola de comandos
    (async () => {
      try {
        const data = await fetchFacebook(url);

        if (!data || !data.medias.length) {
          await react('❌');
          return reply(
            '❌ No pude obtener el video. Prueba con otro link o confirma que la publicación sea pública.\n\n_Nota: por ahora solo funciona con videos, no con fotos._'
          );
        }

        const title = (data.title || 'Video de Facebook').slice(0, 200);

        // HD primero; si falla (por ejemplo, pesa demasiado), prueba con SD
        let sent = false;
        for (const media of data.medias) {
          try {
            // Nunca descargar direcciones internas del servidor
            await assertPublicUrl(media.url);

            await sock.sendMessage(
              from,
              {
                video: { url: media.url },
                mimetype: 'video/mp4',
                caption:
`🎥 *FACEBOOK DOWNLOADER*

*Título:* ${title}
*Calidad:* ${media.quality}

_Nota: no funciona con publicaciones de fotos._`,
              },
              { quoted: msg }
            );
            sent = true;
            break;
          } catch (err) {
            console.error(`[FACEBOOK] Falló la calidad ${media.quality}:`, err.message);
          }
        }

        if (!sent) {
          await react('❌');
          return reply('❌ Encontré el video pero no pude enviarlo. Puede ser demasiado pesado.');
        }

        await react('✅');
      } catch (err) {
        console.error('[FACEBOOK]', err);
        await react('❌');
        await reply(`⚠️ No se pudo descargar el video:\n${err.message || err}`);
      } finally {
        busy.delete(senderNumber);
      }
    })();
  },
};
