const { runtime } = require('../../utils/helpers');
const { reactWithSticker } = require('../../utils/stickerReact');

module.exports = {
  name: 'menu',
  aliases: ['help', 'ayuda', 'comandos'],
  description: 'Muestra el menú de comandos',

  async run({ sock, msg, from, prefix, commands, config, isOwner, user, senderNumber }) {
    // 1) Primero reacciona con el sticker (si no se puede, usa emoji)
    let reacted = false;
    try {
      reacted = await reactWithSticker(sock, msg, 1);
    } catch (err) {
      console.error('[MENU] Error reaccionando con sticker:', err.message);
    }
    if (!reacted) {
      await sock.sendMessage(from, { react: { text: '📜', key: msg.key } }).catch(() => {});
    }

    // 2) Luego manda el menú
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
