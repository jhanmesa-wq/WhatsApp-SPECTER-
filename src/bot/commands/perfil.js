const E = require('../../utils/economy');
const { getUser, numberToJid } = require('../../utils/helpers');
const { resolveTarget, getContext } = require('../../utils/message');

module.exports = {
  name: 'perfil',
  aliases: ['profile', 'yo', 'me'],
  description: 'Muestra tu perfil o el de otra persona: perfil @usuario',

  async run({ sock, msg, from, isGroup, text, senderNumber, isOwner, config }) {
    const reply = (t, mentions) =>
      sock.sendMessage(from, { text: t, ...(mentions ? { mentions } : {}) }, { quoted: msg });

    // ¿Pide el perfil de otra persona?
    const ctx = getContext(msg.message);
    const wantsOther = Boolean(
      (text || '').trim() || (ctx && ((ctx.mentionedJid || []).length || ctx.participant))
    );

    let number = senderNumber;
    if (wantsOther) {
      number = await resolveTarget(sock, msg, text, from);
      if (!number) return reply('❌ No pude identificar a esa persona. Escribe su número completo.');
    }

    const user = getUser(number);
    const acc = E.existing(number) || { wallet: 0, bank: 0, dailyCount: 0 };
    const total = acc.wallet + acc.bank;

    const pos = E.ranking().findIndex((x) => x.number === number);
    const rank = config.owner.includes(number) || (number === senderNumber && isOwner)
      ? '👑 Owner'
      : user.premium
        ? '💎 Premium'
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

    const caption =
`👤 *PERFIL*

📝 Nombre: ${user.registered ? user.name : 'Sin registrar'}
🎂 Edad: ${user.registered ? user.age + ' años' : '-'}
📱 Número: @${number}
🏅 Rango: ${rank}
📅 Registrado: ${since}${warns}

💰 *ECONOMÍA*
👛 Cartera: ${E.money(acc.wallet)}
🏦 Banco: ${E.money(acc.bank)}
💎 Total: ${E.money(total)}
🏆 Posición: ${pos >= 0 ? '#' + (pos + 1) : 'sin ranking'}
🎁 Bonos diarios: ${acc.dailyCount || 0}`;

    const jid = numberToJid(number);

    // Con su foto de perfil si la tiene visible; si no, solo texto
    try {
      const url = await sock.profilePictureUrl(jid, 'image');
      if (url) {
        await sock.sendMessage(from, { image: { url }, caption, mentions: [jid] }, { quoted: msg });
        return;
      }
    } catch {
      // foto privada o sin foto
    }

    return reply(caption, [jid]);
  },
};
