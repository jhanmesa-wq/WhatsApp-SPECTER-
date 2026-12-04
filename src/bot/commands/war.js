const { numberToJid } = require('../../utils/helpers');
const { resolveTarget } = require('../../utils/message');
const { addWarn, clearWarns, banUser, assertCanPunish } = require('../bans');

module.exports = {
  name: 'war',
  aliases: ['warn', 'advertir', 'advertencia'],
  description: 'Pone una advertencia a un usuario (al pasar de 3, ban permanente)',
  groupOnly: true,
  adminOnly: true,
  mainOnly: true,

  async run({ sock, msg, from, text, senderNumber, groupMeta, isBotAdmin, prefix, commandName, config }) {
    const reply = (t, mentions) =>
      sock.sendMessage(from, { text: t, ...(mentions ? { mentions } : {}) }, { quoted: msg });

    const number = await resolveTarget(sock, msg, text, from);
    if (!number) {
      return reply(
        `⚠️ Indica a quién advertir:\n\n${prefix}${commandName} @mención motivo\n(o responde a su mensaje con ${prefix}${commandName} motivo)`
      );
    }

    // El motivo es el texto que no es una mención ni un número
    const reason = String(text || '')
      .split(/\s+/)
      .filter((t) => t && !/^@?\d{5,}$/.test(t))
      .join(' ')
      .trim()
      .slice(0, 100);

    try {
      assertCanPunish(sock, groupMeta, number);
    } catch (err) {
      return reply(`⚠️ ${err.message}`);
    }

    const max = config.war.maxWarns;
    const count = addWarn(from, number, senderNumber, reason);
    const mention = [numberToJid(number)];

    // Pasó el límite: ban permanente
    if (count > max) {
      if (!isBotAdmin) {
        return reply(
          `⚠️ @${number} superó las ${max} advertencias, pero necesito ser *admin* para banearlo.`,
          mention
        );
      }

      try {
        await banUser(sock, from, number, { durationMs: null, by: senderNumber, reason: 'Exceso de advertencias' });
        clearWarns(from, number);
        return reply(
          `⛔ @${number} superó las ${max} advertencias y fue *baneado permanentemente*.`,
          mention
        );
      } catch (err) {
        console.error('[WAR] No pude banear:', err);
        return reply(`⚠️ @${number} superó las ${max} advertencias, pero no pude banearlo: ${err.message}`, mention);
      }
    }

    const left = max - count;
    return reply(
      `⚠️ *ADVERTENCIA* ${count}/${max}\n\n@${number} recibió una advertencia.${reason ? `\n📝 Motivo: ${reason}` : ''}\n\n${
        left === 0
          ? '🚨 Una más y será baneado permanentemente.'
          : `Le quedan ${left} antes de pasar el límite.`
      }`,
      mention
    );
  },
};
