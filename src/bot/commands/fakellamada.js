const FALLBACK_AVATAR = 'https://files.catbox.moe/nwvkbt.png';
const API = 'https://apiii-xrina.my.id/canvas';
const COOLDOWN_MS = 10 * 1000;

const last = new Map();

async function getAvatar(sock, jids) {
  for (const j of jids) {
    if (!j) continue;
    try {
      const url = await sock.profilePictureUrl(j, 'image');
      if (url) return url;
    } catch {
      // foto privada o sin foto: se prueba con la siguiente
    }
  }
  return FALLBACK_AVATAR;
}

module.exports = {
  name: 'fakellamada',
  aliases: ['fakecall', 'fakecall-android', 'fakecall-ios', 'fakellamada-ios', 'fakecallwa'],
  description: 'Crea una imagen de llamada falsa de WhatsApp: fakellamada nombre | duración',

  async run({ sock, msg, from, text, sender, rawSender, senderNumber, prefix, commandName }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });
    const react = (emoji) => sock.sendMessage(from, { react: { text: emoji, key: msg.key } });

    const input = String(text || '').trim();

    if (!input.includes('|')) {
      return reply(
`📞 *LLAMADA FALSA*

Crea una imagen que parece una llamada de WhatsApp (solo para bromas).

*Comandos:*
- *${prefix}fakellamada* (pantalla de Android)
- *${prefix}fakecall-ios* (pantalla de iPhone)

*Cómo usarlo:*
Escribe el *nombre* y la *duración* separados por una barra |

*Ejemplos:*
- *${prefix}fakellamada Zann | 03:33:33*
- *${prefix}fakecall-ios Mi amor | 12:00:00*

La foto de la llamada es tu foto de perfil.`
      );
    }

    const [rawName, rawDuration] = input.split('|').map((v) => v.trim());
    const nombre = String(rawName || '').replace(/[\u0000-\u001F]/g, '').slice(0, 30);
    const duracion = String(rawDuration || '');

    if (!nombre) return reply('❌ El nombre de quien llama no puede estar vacío.');
    if (!duracion) return reply('❌ La duración no puede estar vacía.');
    if (!/^[0-9:]{1,8}$/.test(duracion)) return reply('❌ La duración solo puede tener números y dos puntos. Ejemplo: 03:33');

    const wait = COOLDOWN_MS - (Date.now() - (last.get(senderNumber) || 0));
    if (wait > 0) return reply(`⏳ Espera ${Math.ceil(wait / 1000)} segundos más.`);
    last.set(senderNumber, Date.now());

    await react('⏳');

    try {
      const pp = await getAvatar(sock, [rawSender, sender]);
      const endpoint = /ios/i.test(commandName) ? 'call-ios' : 'call-andro';

      const api = new URL(`${API}/${endpoint}`);
      api.searchParams.set('pp', pp);
      api.searchParams.set('nama', nombre);
      api.searchParams.set('durasi', duracion);

      const res = await fetch(api, { signal: AbortSignal.timeout(60000) });
      if (!res.ok) throw new Error(`El servicio respondió HTTP ${res.status}.`);

      const type = res.headers.get('content-type') || '';
      const buffer = Buffer.from(await res.arrayBuffer());

      // Si no devuelve una imagen, es un JSON de error
      if (!type.includes('image') || !buffer.length) throw new Error('El servicio no devolvió una imagen.');
      if (buffer.length > 10 * 1024 * 1024) throw new Error('La imagen es demasiado grande.');

      await sock.sendMessage(from, { image: buffer }, { quoted: msg });
      await react('📞');
    } catch (err) {
      console.error('[FAKELLAMADA]', err);
      await react('❌');
      await reply(`⚠️ No se pudo crear la imagen:\n${err.message || err}`);
    }
  },
};
