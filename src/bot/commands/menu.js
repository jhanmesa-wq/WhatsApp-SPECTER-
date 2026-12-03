
const { proto, generateWAMessageFromContent } = require('@whiskeysockets/baileys');
const { runtime } = require('../../utils/helpers');
const { reactWithSticker } = require('../../utils/stickerReact');

// Botones de link (cta_url). Se mandan con relayMessage.
async function sendWithButtons(sock, from, text, mentions, buttons, footer) {
  const isGroup = from.endsWith('@g.us');
  const IM = proto.Message.InteractiveMessage;

  const content = generateWAMessageFromContent(
    from,
    {
      viewOnceMessage: {
        message: {
          messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 },
          interactiveMessage: IM.create({
            body: IM.Body.create({ text }),
            footer: IM.Footer.create({ text: footer }),
            header: IM.Header.create({ title: '', subtitle: '', hasMediaAttachment: false }),
            nativeFlowMessage: IM.NativeFlowMessage.create({
              buttons: buttons.map((b) => ({
                name: 'cta_url',
                buttonParamsJson: JSON.stringify({
                  display_text: b.text,
                  url: b.url,
                  merchant_url: b.url,
                }),
              })),
            }),
            contextInfo: { mentionedJid: mentions },
          }),
        },
      },
    },
    { userJid: sock.user.id }
  );

  const additionalNodes = [
    {
      tag: 'biz',
      attrs: {},
      content: [
        {
          tag: 'interactive',
          attrs: { type: 'native_flow', v: '1' },
          content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }],
        },
      ],
    },
  ];
  if (!isGroup) additionalNodes.push({ tag: 'bot', attrs: { biz_bot: '1' } });

  await sock.relayMessage(from, content.message, { messageId: content.key.id, additionalNodes });
}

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
        if (c.adminOnly) tags.push('🛡️');
        return `│ ➤ ${p}${c.name} ${tags.join('')}\n│    ${c.description || 'Sin descripción'}`;
      })
      .join('\n');

    const rango = isOwner ? '👑 Owner' : user.premium ? '💎 Premium' : '👤 Usuario';
    const nombre = user.registered ? user.name : 'Sin registrar';

    // Links: canal, owner y grupo
    const ownerNumber = config.owner[0];
    const links = [];
    if (config.links.channel) links.push({ text: '📢 Canal', url: config.links.channel });
    if (ownerNumber) links.push({ text: '👑 Owner', url: `https://wa.me/${ownerNumber}` });
    if (config.links.group) links.push({ text: '👥 Grupo', url: config.links.group });

    let text =
`╭━━━━━━━━━━━━━━━━━━╮
┃   🤖 *${config.botName}*
╰━━━━━━━━━━━━━━━━━━╯

╭─「 *INFORMACIÓN* 」
│ 👤 Usuario: @${senderNumber}
│ 📝 Nombre: ${nombre}
│ 🏅 Rango: ${rango}
│ ⏱️ Activo: ${runtime(process.uptime())}
│ 🔣 Prefijos: ${config.prefix.join(' ')}
╰──────────────────

╭─「 *COMANDOS* 」
${lines}
╰──────────────────

👑 owner  💎 premium  👥 grupos  🛡️ admins`;

    const mentions = [`${senderNumber}@s.whatsapp.net`];

    // Botones (si están activados). Si falla el envío, cae a links en texto.
    if (config.menuButtons && links.length) {
      try {
        await sendWithButtons(sock, from, text, mentions, links, config.botName);
        return;
      } catch (err) {
        console.error('[MENU] No se pudieron enviar los botones, uso texto:', err.message);
      }
    }

    if (links.length) {
      text += '\n\n🔗 *Enlaces*\n' + links.map((l) => `${l.text}: ${l.url}`).join('\n');
    }

    await sock.sendMessage(from, { text, mentions }, { quoted: msg });
  },
};
