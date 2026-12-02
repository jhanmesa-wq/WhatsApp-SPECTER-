const { runtime } = require('../../utils/helpers');

module.exports = {
  name: 'menu',
  aliases: ['help', 'ayuda', 'comandos'],
  description: 'Muestra el menú de comandos',

  async run({ sock, msg, from, prefix, commands, config, isOwner, user, senderNumber }) {
    const unique = [...new Set(commands.values())];
    const p = prefix;

    const lines = unique
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((c) => {
        const tags = [];
        if (c.ownerOnly) tags.push('👑');
        if (c.premiumOnly) tags.push('💎');
        if (c.groupOnly) tags.push('👥');
        return `│ ➤ ${p}${c.name} ${tags.join('')}\n│    ${c.description || 'Sin descripción'}`;
      })
      .join('\n');

    const rango = isOwner ? '👑 Owner' : user.premium ? '💎 Premium' : '👤 Usuario';

    const text =
`╭━━━━━━━━━━━━━━━━━━╮
┃   🤖 *${config.botName}*
╰━━━━━━━━━━━━━━━━━━╯

╭─「 *INFORMACIÓN* 」
│ 👤 Usuario: @${senderNumber}
│ 🏅 Rango: ${rango}
│ ⏱️ Activo: ${runtime(process.uptime())}
│ 🔣 Prefijos: ${config.prefix.join(' ')}
╰──────────────────

╭─「 *COMANDOS* 」
${lines}
╰──────────────────

👑 owner  💎 premium  👥 grupos`;

    await sock.sendMessage(
      from,
      { text, mentions: [`${senderNumber}@s.whatsapp.net`] },
      { quoted: msg }
    );
  },
};
