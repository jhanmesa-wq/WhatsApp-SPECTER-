const { proto, generateWAMessageFromContent } = require('@whiskeysockets/baileys');
const { runtime } = require('../../utils/helpers');
const { reactWithSticker } = require('../../utils/stickerReact');

// ==========================================
// CATEGORÍAS DEL MENÚ
// ==========================================

const CATEGORIES = [
  {
    title: '👤 Usuario',
    commands: ['menu', 'ping', 'owner', 'register', 'code', 'delcode', 'ver'],
  },
  {
    title: '📥 Descargas',
    commands: ['tiktok', 'mediafire', 'gdrive'],
  },
  {
    title: '🎨 Creación',
    commands: ['s', 'saudio', 'hd', 'txtcanva', 'logo', 'crear'],
  },
  {
    title: '🔄 Conversión',
    commands: ['toimg', 'tovid'],
  },
  {
    title: '🛡️ Grupos (admins)',
    commands: [
      'open', 'close', 'kick', 'ban', 'unban', 'war', 'unwar',
      'antilink', 'antispam', 'welcome', 'tema', 'reactkick', 'kickall',
    ],
  },
  {
    title: '👑 Owner',
    ownerOnly: true,
    commands: [
      'addowner', 'delowner', 'addprem', 'delprem', 'estado',
      'rstc', 'canals', 'tv2', 'antikudeta',
    ],
  },
];

// ==========================================
// UTILIDADES
// ==========================================

const clip = (s, n) =>
  String(s).length > n
    ? String(s).slice(0, n - 1) + '…'
    : String(s);

function getDateInfo() {
  const now = new Date();

  return (
    now.toLocaleDateString('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }) +
    ' • ' +
    now.toLocaleTimeString('id-ID', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }) +
    ' WIB'
  );
}

// ==========================================
// ORGANIZAR COMANDOS POR CATEGORÍAS
// ==========================================

function buildGroups(commands, isOwner) {
  const byName = new Map();

  for (const c of new Set(commands.values())) {
    byName.set(c.name, c);
  }

  const used = new Set();
  const groups = [];

  for (const cat of CATEGORIES) {
    if (cat.ownerOnly && !isOwner) {
      cat.commands.forEach(n => used.add(n));
      continue;
    }

    const list = cat.commands
      .map(n => byName.get(n))
      .filter(Boolean)
      .filter(c => isOwner || !c.ownerOnly);

    list.forEach(c => used.add(c.name));

    if (list.length) {
      groups.push({
        title: cat.title,
        list,
      });
    }
  }

  // Comandos nuevos que no estén registrados en categorías

  const others = [...byName.values()]
    .filter(c => !used.has(c.name))
    .filter(c => isOwner || !c.ownerOnly)
    .sort((a, b) => a.name.localeCompare(b.name));

  if (others.length) {
    groups.push({
      title: '📦 Otros',
      list: others,
    });
  }

  return groups;
}

// ==========================================
// ETIQUETAS DE PERMISOS
// ==========================================

function tags(c) {
  const t = [];

  if (c.ownerOnly) t.push('👑');
  if (c.premiumOnly) t.push('💎');
  if (c.groupOnly) t.push('👥');
  if (c.adminOnly) t.push('🛡️');

  return t.join('');
}

// ==========================================
// GENERAR TEXTO DE UNA CATEGORÍA
// ==========================================

function buildCategoryText(group, prefix) {
  const commands = group.list.map(c => {
    return (
      `│ ➤ ${prefix}${c.name} ${tags(c)}\n` +
      `│    ${c.description || 'Sin descripción'}`
    );
  }).join('\n');

  return (
    `╭━━━━━━━━━━━━━━━━━━╮\n` +
    `┃ ${group.title}\n` +
    `╰━━━━━━━━━━━━━━━━━━╯\n\n` +
    `📚 *Comandos disponibles: ${group.list.length}*\n\n` +
    `${commands}\n\n` +
    `╰━━━━━━━━━━━━━━━━━━╯\n\n` +
    `💡 Usa ${prefix} antes del comando.`
  );
}

// ==========================================
// MENÚ INTERACTIVO DE CATEGORÍAS
// ==========================================

async function sendWithButtons(
  sock,
  from,
  text,
  mentions,
  groups,
  links,
  footer
) {
  const isGroup = from.endsWith('@g.us');
  const IM = proto.Message.InteractiveMessage;

  // Cada fila representa una categoría.
  // Al seleccionarla se devuelve su identificador.

  const sections = [
    {
      title: '📂 CATEGORÍAS DISPONIBLES',
      rows: groups.map((g, index) => ({
        header: '',
        title: clip(g.title, 24),
        description: clip(
          `${g.list.length} comandos disponibles · Toca para abrir`,
          72
        ),
        id: `menu_categoria:${index}`,
      })),
    },
  ];

  const buttons = [
    {
      name: 'single_select',
      buttonParamsJson: JSON.stringify({
        title: '📂 Seleccionar categoría',
        sections,
      }),
    },

    ...links.map(b => ({
      name: 'cta_url',
      buttonParamsJson: JSON.stringify({
        display_text: b.text,
        url: b.url,
        merchant_url: b.url,
      }),
    })),
  ];

  const content = generateWAMessageFromContent(
    from,
    {
      viewOnceMessage: {
        message: {
          messageContextInfo: {
            deviceListMetadata: {},
            deviceListMetadataVersion: 2,
          },

          interactiveMessage: IM.create({
            body: IM.Body.create({
              text,
            }),

            footer: IM.Footer.create({
              text: footer,
            }),

            header: IM.Header.create({
              title: '',
              subtitle: '',
              hasMediaAttachment: false,
            }),

            nativeFlowMessage: IM.NativeFlowMessage.create({
              buttons,
            }),

            contextInfo: {
              mentionedJid: mentions,
            },
          }),
        },
      },
    },
    {
      userJid: sock.user.id,
    }
  );

  const additionalNodes = [
    {
      tag: 'biz',
      attrs: {},
      content: [
        {
          tag: 'interactive',
          attrs: {
            type: 'native_flow',
            v: '1',
          },
          content: [
            {
              tag: 'native_flow',
              attrs: {
                v: '9',
                name: 'mixed',
              },
            },
          ],
        },
      ],
    },
  ];

  if (!isGroup) {
    additionalNodes.push({
      tag: 'bot',
      attrs: {
        biz_bot: '1',
      },
    });
  }

  await sock.relayMessage(
    from,
    content.message,
    {
      messageId: content.key.id,
      additionalNodes,
    }
  );
}

// ==========================================
// DETECTAR SELECCIÓN DE CATEGORÍA
// ==========================================

function getSelectedCategory(msg) {
  let message = msg.message || {};

  if (message.ephemeralMessage) {
    message = message.ephemeralMessage.message || {};
  }

  if (message.viewOnceMessage) {
    message = message.viewOnceMessage.message || {};
  }

  if (message.viewOnceMessageV2) {
    message = message.viewOnceMessageV2.message || {};
  }

  // Respuesta de lista interactiva

  const listResponse =
    message.listResponseMessage?.singleSelectReply?.selectedRowId;

  if (listResponse) {
    return listResponse;
  }

  // Respuesta de botón interactivo

  const nativeResponse =
    message.interactiveResponseMessage?.nativeFlowResponseMessage?.paramsJson;

  if (nativeResponse) {
    try {
      const data = JSON.parse(nativeResponse);

      return (
        data.id ||
        data.selected_id ||
        data.row_id ||
        null
      );
    } catch {
      return null;
    }
  }

  return null;
}

// ==========================================
// RESPONDER CUANDO EL USUARIO ELIGE CATEGORÍA
// ==========================================

async function handleCategorySelection({
  sock,
  msg,
  from,
  commands,
  isOwner,
  prefix,
}) {
  const selected = getSelectedCategory(msg);

  if (!selected || !selected.startsWith('menu_categoria:')) {
    return false;
  }

  const index = Number(
    selected.split(':')[1]
  );

  if (!Number.isInteger(index) || index < 0) {
    return false;
  }

  const groups = buildGroups(commands, isOwner);
  const group = groups[index];

  if (!group) {
    await sock.sendMessage(
      from,
      {
        text: '⚠️ Esta categoría ya no está disponible. Ejecuta nuevamente el menú.',
      },
      {
        quoted: msg,
      }
    );

    return true;
  }

  const text = buildCategoryText(group, prefix);

  await sock.sendMessage(
    from,
    {
      text,
    },
    {
      quoted: msg,
    }
  );

  return true;
}

// ==========================================
// COMANDO PRINCIPAL MENU
// ==========================================

module.exports = {
  name: 'menu',
  aliases: ['help', 'ayuda', 'comandos'],
  description: 'Muestra el menú de categorías',

  handleCategorySelection,

  async run({
    sock,
    msg,
    from,
    prefix,
    commands,
    config,
    isOwner,
    user,
    senderNumber,
  }) {

    // 1. REACCIÓN CON STICKER

    let reacted = false;

    try {
      reacted = await reactWithSticker(sock, msg, 1);
    } catch (err) {
      console.error(
        '[MENU] Error reaccionando con sticker:',
        err.message
      );
    }

    if (!reacted) {
      await sock.sendMessage(
        from,
        {
          react: {
            text: '📜',
            key: msg.key,
          },
        }
      ).catch(() => {});
    }

    // 2. CONSTRUIR CATEGORÍAS

    const groups = buildGroups(commands, isOwner);

    const total = groups.reduce(
      (n, g) => n + g.list.length,
      0
    );

    // 3. INFORMACIÓN DEL USUARIO

    const rango = isOwner
      ? '👑 Owner'
      : user.premium
        ? '💎 Premium'
        : '👤 Usuario';

    const nombre = user.registered
      ? user.name
      : 'Sin registrar';

    // 4. FECHA Y HORA

    const dateInfo = getDateInfo();

    // 5. ENLACES

    const ownerNumber = config.owner[0];

    const links = [];

    if (config.links.channel) {
      links.push({
        text: '📢 Canal',
        url: config.links.channel,
      });
    }

    if (ownerNumber) {
      links.push({
        text: '👑 Owner',
        url: `https://wa.me/${ownerNumber}`,
      });
    }

    if (config.links.group) {
      links.push({
        text: '👥 Grupo',
        url: config.links.group,
      });
    }

    // 6. INFORMACIÓN PRINCIPAL DEL MENÚ

    const info =
`╭━━━━━━━━━━━━━━━━━━╮
┃   🤖 *${config.botName}*
╰━━━━━━━━━━━━━━━━━━╯

╭─「 *INFORMACIÓN* 」
│ 👤 Usuario: @${senderNumber}
│ 📝 Nombre: ${nombre}
│ 🏅 Rango: ${rango}
│ ⏱️ Activo: ${runtime(process.uptime())}
│ 📅 Fecha: ${dateInfo}
│ 🔣 Prefijos: ${config.prefix.join(' ')}
│ 📚 Categorías: ${groups.length}
│ ⚙️ Comandos: ${total}
╰──────────────────

╭─「 *MENÚ DE CATEGORÍAS* 」
│ Selecciona una categoría
│ para visualizar sus comandos.
╰──────────────────`;

    const mentions = [
      `${senderNumber}@s.whatsapp.net`,
    ];

    // 7. MENÚ INTERACTIVO

    if (config.menuButtons) {
      try {
        await sendWithButtons(
          sock,
          from,
          `${info}\n\n👇 *Selecciona una categoría:*`,
          mentions,
          groups,
          links,
          config.botName
        );

        return;

      } catch (err) {
        console.error(
          '[MENU] No se pudo enviar el menú interactivo:',
          err.message
        );
      }
    }

    // 8. RESPALDO EN TEXTO SI LOS BOTONES FALLAN

    const categoryList = groups
      .map((g, index) =>
        `${index + 1}. ${g.title} (${g.list.length} comandos)`
      )
      .join('\n');

    let text =
      `${info}\n\n` +
      `📂 *CATEGORÍAS DISPONIBLES*\n\n` +
      `${categoryList}\n\n` +
      `⚠️ Los botones interactivos están desactivados o no disponibles.`;

    if (links.length) {
      text +=
        '\n\n🔗 *ENLACES*\n' +
        links.map(l => `${l.text}: ${l.url}`).join('\n');
    }

    await sock.sendMessage(
      from,
      {
        text,
        mentions,
      },
      {
        quoted: msg,
      }
    );
  },
};
            
