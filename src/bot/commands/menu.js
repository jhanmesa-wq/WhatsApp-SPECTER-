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
      await sock.sendMessage(from, {
        react: {
          text: '📜',
          key: msg.key
        }
      }).catch(() => {});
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

    const rango = isOwner
      ? '👑 Owner'
      : user.premium
        ? '💎 Premium'
        : '👤 Usuario';

    // =========================================================
    // CONFIGURACIÓN DE BOTONES
    // =========================================================

    // Número del creador/owner.
    // Puede venir como:
    // config.owner
    // config.ownerNumber
    // config.ownerPhone
    const ownerNumber =
      config.owner ||
      config.ownerNumber ||
      config.ownerPhone ||
      '+51972098722';

    // Canal configurado.
    // Puede ser directamente un enlace:
    // https://whatsapp.com/channel/XXXXXXXX
    const channelLink =
      config.channel ||
      config.channelLink ||
      config.canal ||
      config.canalLink ||
      '';

    // Grupo configurado.
    // Puede ser directamente un enlace:
    // https://chat.whatsapp.com/XXXXXXXX
    const groupLink =
      config.group ||
      config.groupLink ||
      config.grupo ||
      config.grupoLink ||
      '';

    // Limpia el número del owner para crear el enlace wa.me
    const cleanOwnerNumber = String(ownerNumber)
      .replace(/[^0-9]/g, '');

    // Enlace del creador
    const ownerLink = cleanOwnerNumber
      ? `https://wa.me/${cleanOwnerNumber}`
      : '';

    // =========================================================
    // TEXTO DEL MENÚ
    // =========================================================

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

    // =========================================================
    // BOTONES
    // =========================================================

    const templateButtons = [];

    // BOTÓN CREADOR
    if (ownerLink) {
      templateButtons.push({
        index: templateButtons.length + 1,
        urlButton: {
          displayText: '👑 CREADOR',
          url: ownerLink
        }
      });
    }

    // BOTÓN CANAL
    if (channelLink) {
      templateButtons.push({
        index: templateButtons.length + 1,
        urlButton: {
          displayText: '📢 CANAL',
          url: channelLink
        }
      });
    }

    // BOTÓN GRUPO
    if (groupLink) {
      templateButtons.push({
        index: templateButtons.length + 1,
        urlButton: {
          displayText: '👥 GRUPO',
          url: groupLink
        }
      });
    }

    // =========================================================
    // ENVÍO DEL MENÚ
    // =========================================================

    const messageData = {
      text,
      mentions: [`${senderNumber}@s.whatsapp.net`]
    };

    // Solo agrega los botones si existe al menos uno configurado.
    // Esto mantiene el menú funcionando aunque alguna configuración
    // todavía no exista.
    if (templateButtons.length > 0) {
      messageData.templateButtons = templateButtons;
    }

    await sock.sendMessage(
      from,
      messageData,
      { quoted: msg }
    );
  },
};
