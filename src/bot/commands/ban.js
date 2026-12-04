const { numberToJid } = require('../../utils/helpers');
const { resolveTarget } = require('../../utils/message');
const { banUser, parseDuration, formatDuration } = require('../bans');

module.exports = {
  name: 'ban',
  aliases: ['banear'],
  description: 'Banea a un usuario: ban @user (permanente) o ban @user 2h (temporal)',
  groupOnly: true,
  adminOnly: true,
  botAdminOnly: true,
  mainOnly: true,

  async run({ sock, msg, from, args, rawSender, senderNumber, prefix, commandName, config }) {
    const reply = (t, mentions) =>
      sock.sendMessage(from, { text: t, ...(mentions ? { mentions } : {}) }, { quoted: msg });

    // Separa la duración (30m, 2h, 1d) del resto, para no confundirla con el número del usuario
    const rest = [...args];
    let durationMs = null;
    const idx = rest.findIndex((a) => parseDuration(a) !== null);
    if (idx !== -1) {
      durationMs = parseDuration(rest[idx]);
      rest.splice(idx, 1);
    }

    const usage =
`⛔ *Ban*

Permanente:
${prefix}${commandName} @mención

Temporal (lo vuelvo a agregar al terminar):
${prefix}${commandName} @mención 2h
${prefix}${commandName} @mención 30m
${prefix}${commandName} @mención 1d

También puedes responder a su mensaje.`;

    const number = await resolveTarget(sock, msg, rest.join(' '), from);
    if (!number) return reply(usage);

    if (durationMs !== null) {
      if (durationMs < 60000) return reply('❌ La duración mínima es 1 minuto.');
      if (durationMs > config.ban.maxDays * 86400000) {
        return reply(`❌ La duración máxima es de ${config.ban.maxDays} días. Para más tiempo usa un ban permanente.`);
      }
    }

    try {
      const { wasInGroup } = await banUser(sock, from, number, {
        durationMs,
        by: senderNumber,
      });

      const mention = [numberToJid(number)];

      if (durationMs !== null) {
        return reply(
          `⛔ @${number} fue baneado por *${formatDuration(durationMs)}*.\n⏰ Lo vuelvo a agregar automáticamente cuando termine.`,
          mention
        );
      }

      return reply(
        wasInGroup
          ? `⛔ @${number} fue baneado *permanentemente*.\nSi vuelve a entrar, lo expulso otra vez.`
          : `⛔ @${number} no estaba en el grupo, pero quedó baneado *permanentemente*.`,
        mention
      );
    } catch (err) {
      console.error('[BAN]', err);
      return reply(`⚠️ ${err.message}`);
    }
  },
};
