const { numberToJid } = require('../../utils/helpers');
const { resolveTarget } = require('../../utils/message');
const { getWarns, removeWarn } = require('../bans');

module.exports = {
  name: 'unwar',
  aliases: ['unwarn', 'quitaradvertencia'],
  description: 'Quita una advertencia (o todas con "all")',
  groupOnly: true,
  adminOnly: true,


  async run({ sock, msg, from, args, text, prefix, commandName }) {
    const reply = (t, mentions) =>
      sock.sendMessage(from, { text: t, ...(mentions ? { mentions } : {}) }, { quoted: msg });

    const all = args.some((a) => a.toLowerCase() === 'all' || a.toLowerCase() === 'todas');
    const cleaned = args.filter((a) => !['all', 'todas'].includes(a.toLowerCase())).join(' ');

    const number = await resolveTarget(sock, msg, cleaned, from);
    if (!number) {
      return reply(`⚠️ Indica a quién:\n\n${prefix}${commandName} @mención\n${prefix}${commandName} @mención all`);
    }

    const mention = [numberToJid(number)];
    if (!getWarns(from, number)) return reply(`ℹ️ @${number} no tiene advertencias.`, mention);

    const left = removeWarn(from, number, all);
    return reply(
      all
        ? `✅ Se quitaron todas las advertencias de @${number}.`
        : `✅ Se quitó una advertencia de @${number}. Le quedan ${left}.`,
      mention
    );
  },
};
