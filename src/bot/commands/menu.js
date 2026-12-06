
const { proto, generateWAMessageFromContent } = require('@whiskeysockets/baileys');
const { runtime } = require('../../utils/helpers');
const { reactWithSticker } = require('../../utils/stickerReact');
const { getMenuVideo } = require('../../utils/menuVideo');

// Comandos internos que no se muestran
const HIDDEN = ['ytget'];

// Zona horaria
const TIMEZONE = process.env.BOT_TIMEZONE || 'America/Lima';

// ==========================================
// CATEGORÍAS DEL MENÚ
// ==========================================

const CATEGORIES = [
  {
    title: '👤 Usuario',
    commands: ['menu', 'ping', 'owner', 'register', 'myid', 'code', 'delcode'],
  },
  {
    title: '📥 Descargas',
    commands: ['tiktok', 'mediafire', 'gdrive', 'facebook', 'spotify', 'play', 'githup'],
  },
  {
    title: '🎨 Creación',
    commands: ['s', 'saudio', 'hd', 'txtcanva', 'logo', 'fakellamada', 'audio', 'crear'],
  },
  {
    title: '🔄 Conversión',
    commands: ['toimg', 'tovid'],
  },
  {
    title: '🛠️ Herramientas',
    commands: ['ver', 'freefire', 'reactch'],
  },
  {
    title: '🤖 IA y respuestas',
    commands: ['ia', 'iaactua', 'saludo'],
  },
  {
    title: '🎮 Juegos',
    commands: ['serpiente'],
  },
  {
    title: '🛡️ Grupos (admins)',
    commands: [
      'open', 'close', 'kick', 'ban', 'unban', 'war', 'unwar',
      'antilink', 'antispam', 'antixxx', 'welcome', 'tema',
      'reactkick', 'kickall', 'tagall', 'tag', 'fantasmas',
    ],
  },
  {
    title: '👑 Owner',
    ownerOnly: true,
    commands: [
      'addowner', 'delowner', 'addprem', 'delprem', 'estado', 'rstc',
      'canals', 'tv2', 'antikudeta', 'setsaludo', 'setmenuvideo',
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

const norm = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N} ]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

const emojiOf = (title) =>
  ((String(title).match(/^[^\p{L}\p{N}]+/u) || [''])[0]).trim();

const nameOf = (title) =>
  String(title).replace(/^[^\p{L}\p{N}]+/u, '').trim();

function getDateInfo() {
  const now = new Date();

  const date = now.toLocaleDateString('es-PE', {
    timeZone: TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const time = now.toLocaleTimeString('es-PE', {
    timeZone: TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  return `${date} • ${time}`;
}

function tags(c) {
  const t = [];

  if (c.ownerOnly) t.push('👑');
  if (c.premiumOnly) t.push('💎');
  if (c.groupOnly) t.push('👥');
  if (c.adminOnly) t.push('🛡️');

  return t.join('');
}

// ==========================================
// ORGANIZAR COMANDOS POR CATEGORÍAS
// ==========================================

function buildGroups(commands, isOwner) {
  const byName = new Map();

  for (const c of new Set(commands.values())) {
    if (!HIDDEN.includes(c.name)) {
      byName.set(c.name, c);
    }
  }

  const used = new Set();
  const groups = [];

  for (const cat of CATEGORIES) {
    cat.commands.forEach((n) => used.add(n));

    if (cat.ownerOnly && !isOwner) continue;

    const list = cat.commands
      .map((n) => byName.get(n))
      .filter(Boolean)
      .filter((c) => isOwner || !c.ownerOnly);

    if (list.length) {
      groups.push({
        title: cat.title,
        list,
      });
    }
  }

  // Comandos que no pertenecen a ninguna categoría
  const others = [...byName.values()]
    .filter((c) => !used.has(c.name))
    .filter((c) => isOwner || !c.ownerOnly)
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
// BUSCAR CATEGORÍA
// ==========================================

function findGroup(groups, arg) {
  const q = norm(arg);

  if (!q) return null;

  if (/^\d+$/.test(q)) {
    return groups[Number(q) - 1] || null;
  }

  return (
    groups.find((g) => norm(g.title) === q) ||
    groups.find((g) => norm(nameOf(g.title)) === q) ||
    groups.find((g) => norm(nameOf(g.title)).startsWith(q)) ||
    groups.find((g) => norm(g.title).includes(q)) ||
    null
  );
}

// ==========================================
// CONSTRUIR MENÚ GENERAL
// ==========================================

function buildOverview(groups, prefix) {
  return groups
    .map((g, i) => {
      const lines = g.list
        .map((c) => {
          const t = tags(c);

          return `│ ➤ ${prefix}${c.name}${t ? ' ' + t : ''}`;
        })
        .join('\n');

      return `╭─「 *${i + 1}. ${g.title}* 」\n${lines}\n╰──────────────────`;
    })
    .join('\n\n');
}

// ==========================================
// CONSTRUIR DETALLE DE UNA CATEGORÍA
// ==========================================

function buildDetail(group, index, prefix) {
  const lines = group.list
    .map((c) => {
      const t = tags(c);

      let out =
        `│ ➤ ${prefix}${c.name}${t ? ' ' + t : ''}\n` +
        `│    ${c.description || 'Sin descripción'}`;

      const al = (c.aliases || []).slice(0, 4);

      if (al.length) {
        out += `\n│    ↳ ${al.map((a) => prefix + a).join('  ')}`;
      }

      return out;
    })
    .join('\n');

  return (
`╭━━━━━━━━━━━━━━━━━━╮
┃ ${index + 1}. ${group.title}
╰━━━━━━━━━━━━━━━━━━╯

📚 *Comandos: ${group.list.length}*

╭──────────────────
${lines}
╰──────────────────`
  );
}

// ==========================================
// PIE DEL MENÚ
// ==========================================

function footer(prefix) {
  return (
`👑 owner  💎 premium  👥 grupos  🛡️ admins

💡 Ver una categoría: *${prefix}menu <número o nombre>*
   Ejemplo: ${prefix}menu 2 · ${prefix}menu descargas

📖 Todo con descripciones: *${prefix}menu todo*`
  );
}

// ==========================================
// BOTONES DE CATEGORÍAS
// ==========================================

// IMPORTANTE:
// Los botones NO ejecutan los comandos de las categorías.
// Al seleccionar uno, envían:
// .menu Descargas
// .menu Creación
// etc.
//
// El comando menu recibe esa selección y responde
// con un mensaje de texto que contiene todos los comandos.

function categorySections(groups, prefix) {
  const sections = [];

  // Máximo 9 categorías por sección para respetar
  // el límite de 10 filas de WhatsApp.
  for (let i = 0; i < groups.length; i += 9) {
    const part = groups.slice(i, i + 9);

    sections.push({
      title: i === 0
        ? '📂 CATEGORÍAS'
        : `📂 CATEGORÍAS ${Math.floor(i / 9) + 1}`,

      rows: part.map((g) => ({
        header: '',
        title: clip(g.title, 24),
        description: clip(
          `${g.list.length} comandos disponibles · Toca para ver`,
          72
        ),

        // Solo solicita mostrar el contenido de la categoría.
        // No ejecuta ningún comando de descarga, creación, etc.
        id: `${prefix}menu ${nameOf(g.title)}`,
      })),
    });
  }

  // Sección independiente para mostrar todos los comandos.
  sections.push({
    title: '📚 GENERAL',
    rows: [
      {
        header: '',
        title: '📚 Ver todo',
        description: 'Mostrar todas las categorías y comandos',
        id: `${prefix}menu todo`,
      },
    ],
  });

  return sections;
}

// ==========================================
// LISTA DE TODOS LOS COMANDOS
// ==========================================

function commandSections(groups, prefix) {
  const rowFor = (c) => ({
    header: '',
    title: clip(`${prefix}${c.name}`, 24),
    description: clip(
      `${tags(c)} ${c.description || 'Sin descripción'}`.trim(),
      72
    ),
    id: `${prefix}${c.name}`,
  });

  const packed = [];
  let cur = null;

  const flush = () => {
    if (cur) packed.push(cur);
    cur = null;
  };

  for (const g of groups) {
    const rows = g.list.map(rowFor);

    if (rows.length > 10) {
      flush();

      const parts = [];

      for (let i = 0; i < rows.length; i += 10) {
        parts.push(rows.slice(i, i + 10));
      }

      parts.forEach((p, i) => {
        packed.push({
          names: [g.title],
          suffix: `${i + 1}/${parts.length}`,
          rows: p,
        });
      });

      continue;
    }

    if (cur && cur.rows.length + rows.length <= 10) {
      cur.names.push(g.title);
      cur.rows.push(...rows);
    } else {
      flush();

      cur = {
        names: [g.title],
        rows,
      };
    }
  }

  flush();

  return packed.map((s) => {
    let title;

    if (s.names.length === 1) {
      title = s.names[0] + (s.suffix ? ` ${s.suffix}` : '');
    } else {
      title = `${emojiOf(s.names[0])} ${s.names.map(nameOf).join('+')}`;
    }

    return {
      title: clip(title, 24),
      rows: s.rows,
    };
  });
}

// ==========================================
// ENVIAR MENÚ INTERACTIVO
// ==========================================

async function sendMenuMessage(
  sock,
  from,
  text,
  mentions,
  sections,
  links,
  footerText
) {
  const isGroup = from.endsWith('@g.us');
  const IM = proto.Message.InteractiveMessage;

  const buttons = [
    {
      name: 'single_select',
      buttonParamsJson: JSON.stringify({
        title: '📂 Ver categorías',
        sections,
      }),
    },

    ...links.map((b) => ({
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
              text: footerText,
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
// COMANDO MENU
// ==========================================

module.exports = {
  name: 'menu',

  aliases: [
    'help',
    'ayuda',
    'comandos',
  ],

  description:
    'Menú interactivo por categorías con comandos y descripciones',

  async run({
    sock,
    msg,
    from,
    args,
    prefix,
    commands,
    config,
    isOwner,
    user,
    senderNumber,
  }) {
    // Organizar todos los comandos
    const groups = buildGroups(commands, isOwner);

    const arg = args.join(' ').trim();

    const mentions = [
      `${senderNumber}@s.whatsapp.net`,
    ];

    // ======================================
    // MOSTRAR TODOS LOS COMANDOS
    // ======================================

    if (arg) {
      if (/^(todo|todos|all|completo)$/i.test(arg)) {
        const all = groups
          .map((g, i) => buildDetail(g, i, prefix))
          .join('\n\n');

        return sock.sendMessage(
          from,
          {
            text: `${all}\n\n${footer(prefix)}`,
          },
          {
            quoted: msg,
          }
        );
      }

      // ====================================
      // MOSTRAR UNA CATEGORÍA
      // ====================================

      const group = findGroup(groups, arg);

      if (!group) {
        const list = groups
          .map((g, i) => `${i + 1}. ${g.title}`)
          .join('\n');

        return sock.sendMessage(
          from,
          {
            text:
`⚠️ No encontré la categoría *${clip(arg, 30)}*.

📂 *CATEGORÍAS DISPONIBLES*

${list}

💡 Ejemplo:
${prefix}menu descargas
${prefix}menu creacion`,
          },
          {
            quoted: msg,
          }
        );
      }

      // Responder únicamente con los comandos
      // de la categoría seleccionada.
      const index = groups.indexOf(group);

      return sock.sendMessage(
        from,
        {
          text:
`${buildDetail(group, index, prefix)}

💡 Para volver al menú principal:
${prefix}menu`,
        },
        {
          quoted: msg,
        }
      );
    }

    // ======================================
    // MENÚ PRINCIPAL
    // ======================================

    // Reacción con sticker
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

    // ======================================
    // INFORMACIÓN DEL USUARIO
    // ======================================

    const total = groups.reduce(
      (n, g) => n + g.list.length,
      0
    );

    const rango = isOwner
      ? '👑 Owner'
      : user.premium
        ? '💎 Premium'
        : '👤 Usuario';

    const nombre = user.registered
      ? user.name
      : 'Sin registrar';

    // ======================================
    // ENLACES
    // ======================================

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

    // ======================================
    // INFORMACIÓN DEL MENÚ
    // ======================================

    const info =
`╭━━━━━━━━━━━━━━━━━━╮
┃   🤖 *${config.botName}*
╰━━━━━━━━━━━━━━━━━━╯

╭─「 *INFORMACIÓN* 」
│ 👤 Usuario: @${senderNumber}
│ 📝 Nombre: ${nombre}
│ 🏅 Rango: ${rango}
│ ⏱️ Activo: ${runtime(process.uptime())}
│ 📅 Fecha: ${getDateInfo()}
│ 🔣 Prefijos: ${config.prefix.join(' ')}
│ 📂 Categorías: ${groups.length}
│ ⚙️ Comandos: ${total}
╰──────────────────`;

    // ======================================
    // VIDEO DEL MENÚ
    // ======================================

    let video = null;

    try {
      video = await getMenuVideo(config.menuVideo.waitMs);
    } catch (err) {
      console.error(
        '[MENU] Error con el video:',
        err.message
      );
    }

    if (video) {
      await sock.sendMessage(
        from,
        {
          video,
          mimetype: 'video/mp4',
          gifPlayback: true,
        },
        {
          quoted: msg,
        }
      ).catch((err) => {
        console.error(
          '[MENU] No pude enviar el video:',
          err.message
        );
      });
    }

    // ======================================
    // MENÚ INTERACTIVO POR CATEGORÍAS
    // ======================================

    if (config.menuButtons) {
      try {
        // El modo categories muestra botones de categorías.
        // Cada selección devuelve un mensaje con sus comandos.
        // El modo commands conserva la lista de comandos.

        let sections =
          config.menuDropdown === 'categories'
            ? categorySections(groups, prefix)
            : commandSections(groups, prefix);

        if (sections.length > 10) {
          sections = categorySections(groups, prefix);
        }

        await sendMenuMessage(
          sock,
          from,
          `${info}\n\n👇 Toca *📂 Ver categorías* y selecciona una para ver todos sus comandos.`,
          mentions,
          sections,
          links,
          config.botName
        );

        return;
      } catch (err) {
        console.error(
          '[MENU] No se pudo enviar el menú con botones, uso texto:',
          err.message
        );
      }
    }

    // ======================================
    // RESPALDO EN TEXTO
    // ======================================

    let text =
      `${info}\n\n` +
      `${buildOverview(groups, prefix)}\n\n` +
      `${footer(prefix)}`;

    if (links.length) {
      text +=
        '\n\n🔗 *Enlaces*\n' +
        links.map((l) => `${l.text}: ${l.url}`).join('\n');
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
                                     
