const E = require('../../utils/economy');
const { getUser, jidToNumber, canon } = require('../../utils/helpers');
const { resolveTargetFull, getContext } = require('../../utils/message');

module.exports = {
  name: 'perfil',
  aliases: ['profile', 'yo', 'me'],
  description: 'Muestra tu perfil o el de otra persona: perfil @usuario',

  async run({ sock, msg, from, isGroup, text, sender, rawSender, senderNumber, isOwner, config }) {
    const reply = (t, mentions) =>
      sock.sendMessage(from, { text: t, ...(mentions ? { mentions } : {}) }, { quoted: msg });

    // ¿Pide el perfil de otra persona?
    const ctx = getContext(msg.message);
    const wantsOther = Boolean(
      (text || '').trim() || (ctx && ((ctx.mentionedJid || []).length || ctx.participant))
    );

    let number = senderNumber;
    let jid = rawSender || sender;
    let resolved = String(sender || '').endsWith('@s.whatsapp.net');

    if (wantsOther) {
      const full = await resolveTargetFull(sock, msg, text, from);
      if (!full) return reply('❌ No pude identificar a esa persona. Menciónala, responde a su mensaje o escribe su número completo.');
      number = full.number;
      jid = full.jid;
      resolved = full.resolved;
    }

    const user = getUser(number);
    const acc = E.existing(number) || { wallet: 0, bank: 0, dailyCount: 0 };
    const total = acc.wallet + acc.bank;

    const me = canon(number);
    const pos = E.ranking().findIndex((x) => canon(x.number) === me);
    const rank = user.premium
      ? '💎 Premium'
      : require('../../utils/helpers').isOwnerNumber(number) || (!wantsOther && isOwner)
        ? '👑 Owner'
        : '👤 Usuario';

    const since = user.registeredAt
      ? new Date(user.registeredAt).toLocaleDateString('es-PE', {
          timeZone: process.env.BOT_TIMEZONE || 'America/Lima',
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        })
      : '-';

    let warns = '';
    if (isGroup) {
      try {
        const { getWarns } = require('../bans');
        warns = `\n⚠️ Advertencias aquí: ${getWarns(from, number)}/${config.war.maxWarns}`;
      } catch {}
    }

    const tag = jidToNumber(jid);

    const caption =
`👤 *PERFIL*

📝 Nombre: ${user.registered ? user.name : 'Sin registrar'}
🎂 Edad: ${user.registered ? user.age + ' años' : '-'}
👤 Usuario: @${tag}
📱 Número: ${resolved ? '+' + number : 'oculto por WhatsApp'}
🏅 Rango: ${rank}
📅 Registrado: ${since}${warns}

💰 *ECONOMÍA*
👛 Cartera: ${E.money(acc.wallet)}
🏦 Banco: ${E.money(acc.bank)}
💎 Total: ${E.money(total)}
🏆 Posición: ${pos >= 0 ? '#' + (pos + 1) : 'sin ranking'}
🎁 Bonos diarios: ${acc.dailyCount || 0}`;

    // Con su foto de perfil si la tiene visible; si no, solo texto
    const tries = [jid, resolved ? `${number}@s.whatsapp.net` : null, sender].filter(Boolean);
    for (const j of [...new Set(tries)]) {
      try {
        const url = await sock.profilePictureUrl(j, 'image');
        if (url) {
          await sock.sendMessage(from, { image: { url }, caption, mentions: [jid] }, { quoted: msg });
          return;
        }
      } catch {
        // foto privada o sin foto: se prueba con el siguiente identificador
      }
    }

    return reply(caption, [jid]);
  },
};
