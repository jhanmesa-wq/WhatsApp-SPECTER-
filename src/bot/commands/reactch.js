const config = require('../../config');

const POST_RE = /^https?:\/\/(?:www\.)?whatsapp\.com\/channel\/([A-Za-z0-9_-]+)\/(\d+)/i;
const last = new Map();

module.exports = {
  name: 'reactch',
  aliases: ['chreact', 'rc', 'rch', 'reactchannel'],
  description: 'Reacciona a una publicación de un canal: reactch link|😍,👍',
  premiumOnly: true,
  mainOnly: true,

  async run({ sock, msg, from, text, senderNumber, prefix, commandName }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });
    const react = (emoji) => sock.sendMessage(from, { react: { text: emoji, key: msg.key } });
    const cfg = config.reactch;

    const usage =
`📣 *REACCIÓN EN CANAL*

${prefix}${commandName} <link de la publicación>|<emoji,emoji2,...>

*Ejemplo:*
${prefix}${commandName} https://whatsapp.com/channel/xxxxx/100|🥰,👍,❤️,😍

El link debe ser de una *publicación* del canal (termina en un número).`;

    const raw = String(text || '').trim();
    if (!raw) return reply(usage);
    if (!raw.includes('|')) return reply(`❌ Formato incorrecto. Separa el link y las reacciones con |\n\n${usage}`);

    const cut = raw.indexOf('|');
    const url = raw.slice(0, cut).trim();
    const reactions = raw
      .slice(cut + 1)
      .split(',')
      .map((r) => r.trim())
      .filter(Boolean);

    const m = url.match(POST_RE);
    if (!m) return reply(`❌ El link no es de una publicación de canal de WhatsApp.\n\n${usage}`);
    const [, code, serverId] = m;

    if (!reactions.length) return reply('❌ La lista de reacciones no puede estar vacía.');
    if (reactions.length > cfg.maxEmojis) return reply(`❌ Máximo ${cfg.maxEmojis} reacciones.`);
    if (reactions.some((r) => !/\p{Extended_Pictographic}/u.test(r) || r.length > 16)) {
      return reply('❌ Solo se permiten emojis en la lista de reacciones.');
    }

    const wait = cfg.cooldownMs - (Date.now() - (last.get(senderNumber) || 0));
    if (wait > 0) return reply(`⏳ Espera ${Math.ceil(wait / 1000)} segundos más.`);
    last.set(senderNumber, Date.now());

    await react('⏳');

    try {
      // ----- Con clave: servicio externo (reacciones desde otras cuentas) -----
      if (cfg.apiKey) {
        const api = new URL('https://apiii-xrina.my.id/tools/rch');
        api.searchParams.set('url', url);
        api.searchParams.set('reaction', reactions.join(','));
        api.searchParams.set('apikey', cfg.apiKey);

        const res = await fetch(api, { signal: AbortSignal.timeout(30000) });
        const data = await res.json().catch(() => null);

        if (!res.ok || !data || !data.status) {
          await react('❌');
          return reply(
            `❌ *No se pudo:* ${(data && (data.message || (data.data && data.data.message))) || `el servicio respondió HTTP ${res.status}`}`
          );
        }

        await react('✅');
        return reply(
`📣 *REACCIÓN EN CANAL*

*Estado:* ${(data.data && data.data.message) || 'Reacciones enviadas'}
*Total:* ${reactions.length}
*Reacciones:* ${reactions.join(' ')}
*Link:* ${(data.data && data.data.url) || url}`
        );
      }

      // ----- Sin clave: el bot reacciona con su propia cuenta (una sola reacción) -----
      if (typeof sock.newsletterMetadata !== 'function' || typeof sock.newsletterReactMessage !== 'function') {
        await react('❌');
        return reply('⚠️ Tu versión de Baileys no puede reaccionar en canales. Configura XRINA_API_KEY para usar el servicio externo.');
      }

      const info = await sock.newsletterMetadata('invite', code);
      if (!info || !info.id) throw new Error('No encontré ese canal.');

      await sock.newsletterReactMessage(info.id, serverId, reactions[0]);

      await react('✅');
      return reply(
        `📣 Reaccioné con ${reactions[0]} a la publicación.` +
          (reactions.length > 1 ? '\n\nℹ️ Con la cuenta del bot solo puedo poner una reacción. Para varias hace falta XRINA_API_KEY.' : '')
      );
    } catch (err) {
      console.error('[REACTCH]', err);
      await react('❌');
      return reply(`⚠️ No se pudo reaccionar:\n${err.message || err}`);
    }
  },
};
