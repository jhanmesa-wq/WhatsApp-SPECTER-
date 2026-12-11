
const {
  proto,
  generateWAMessageFromContent,
  prepareWAMessageMedia
} = require('@whiskeysockets/baileys');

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
    key: 'usuario',
    title: '👤 Usuario',
    desc: 'Tu perfil, registro y sub-bot',
    commands: ['menu', 'ping', 'owner', 'register', 'myid', 'code', 'delcode'],
  },
  {
    key: 'descargas',
    title: '📥 Descargas',
    desc: 'Videos, música y archivos de internet',
    commands: ['tiktok', 'mediafire', 'gdrive', 'facebook', 'spotify', 'play', 'githup'],
  },
  {
    key: 'creacion',
    title: '🎨 Creación',
    desc: 'Stickers, imágenes, audios y archivos',
    commands: ['s', 'saudio', 'hd', 'txtcanva', 'logo', 'fakellamada', 'audio', 'crear'],
  },
  {
    key: 'conversion',
    title: '🔄 Conversión',
    desc: 'Pasa stickers a foto o video',
    commands: ['toimg', 'tovid'],
  },
  {
    key: 'herramientas',
    title: '🛠️ Herramientas',
    desc: 'Ver una vez, Free Fire y canales',
    commands: ['ver', 'freefire', 'reactch'],
  },
  {
    key: 'ia',
    title: '🤖 IA y respuestas',
    desc: 'Chat con IA y saludo con audio',
    commands: ['ia', 'iaactua', 'saludo'],
  },
  {
    key: 'juegos',
    title: '🎮 Juegos',
    desc: 'Diviértete un rato',
    commands: ['serpiente'],
  },
  {
    key: 'grupos',
    title: '🛡️ Grupos (admins)',
    desc: 'Moderación y control del grupo',
    commands: [
      'open', 'close', 'kick', 'ban', 'unban', 'war', 'unwar',
      'antilink', 'antispam', 'antixxx', 'welcome', 'tema',
      'reactkick', 'kickall', 'tagall', 'tag', 'fantasmas',
    ],
  },
  {
    key: 'owner',
    title: '👑 Owner',
    desc: 'Solo para los dueños del bot',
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
// ==========================================
// ESTILO DEL TEXTO
// ==========================================

const LEGEND = '👑 ᴏᴡɴᴇʀ  💎 ᴘʀᴇᴍɪᴜᴍ  👥 ɢʀᴜᴘᴏs  🛡️ ᴀᴅᴍɪɴs';

const SC = {
  a: 'ᴀ', b: 'ʙ', c: 'ᴄ', d: 'ᴅ', e: 'ᴇ', f: 'ғ', g: 'ɢ', h: 'ʜ', i: 'ɪ', j: 'ᴊ',
  k: 'ᴋ', l: 'ʟ', m: 'ᴍ', n: 'ɴ', o: 'ᴏ', p: 'ᴘ', q: 'ǫ', r: 'ʀ', s: 's', t: 'ᴛ',
  u: 'ᴜ', v: 'ᴠ', w: 'ᴡ', x: 'x', y: 'ʏ', z: 'ᴢ',
};

// "Usuario" -> "ᴜsᴜᴀʀɪᴏ" (sin acentos; los emojis se quedan igual)
function smallCaps(s) {
  return String(s)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[a-z]/g, (ch) => SC[ch]);
}

// Descripciones cortas que se ven debajo de cada comando.
// "{p}" se cambia por el prefijo que use la persona.
// Para cualquier otro comando puedes agregar una línea aquí, o poner
// `short: '...'` dentro del propio archivo del comando.
const SHORT = {
  menu: 'Menú de comandos',
  ping: 'Velocidad del bot',
  register: '{p}register nombre.edad',
  myid: 'Tu ID y si eres owner',
  owner: 'Contacto del dueño',
  code: 'Vincular tu sub-bot',
  delcode: 'Borra tu sub-bot',
};

function shortDesc(c, prefix) {
  let d = SHORT[c.name] || c.short;
  if (!d) {
    // Si no hay una corta, se usa la descripción hasta el primer ":" o "("
    d = String(c.description || 'Sin descripción');
    d = d.split(/[:(]/)[0].trim() || d;
  }
  return clip(d.replace(/\{p\}/g, prefix), 40);
}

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
        key: cat.key,
        title: cat.title,
        desc: cat.desc,
        list,
      });
    }
  }

  // Comandos que no tienen categoría
  const others = [...byName.values()]
    .filter((c) => !used.has(c.name))
    .filter((c) => isOwner || !c.ownerOnly)
    .sort((a, b) => a.name.localeCompare(b.name));

  if (others.length) {
    groups.push({
      key: 'otros',
      title: '📦 Otros',
      desc: 'Comandos sin categoría',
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
    groups.find((g) => g.key === q) ||
    groups.find((g) => norm(g.title) === q) ||
    groups.find((g) => norm(g.title).startsWith(q)) ||
    groups.find((g) => norm(g.title).includes(q)) ||
    null
  );
}

// ==========================================
// CONSTRUIR DETALLE DE CATEGORÍA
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
┃ ${group.title}
╰━━━━━━━━━━━━━━━━━━╯
${group.desc ? `_${group.desc}_\n` : ''}
📚 *Comandos: ${group.list.length}*

╭──────────────────
${lines}
╰──────────────────

👑 owner  💎 premium  👥 grupos  🛡️ admins
💡 Volver al menú: *${prefix}menu*`
  );
}

// ==========================================
// MENÚ COMPLETO EN TEXTO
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
function footer(prefix) {
  return (
`${LEGEND}

💡 Ver una categoría con detalles: *${prefix}menu <nombre>*
   Ejemplo: ${prefix}menu descargas  ·  ${prefix}menu grupos
📖 Todo con descripciones: *${prefix}menu todo*`
  );
}


// ==========================================
// ENVIAR MENÚ CON IMAGEN Y BOTONES
// ==========================================

async function sendMenuMessage(
  sock,
  from,
  text,
  mentions,
  groups,
  prefix,
  links,
  footerText,
  imageUrl
) {
  const isGroup = from.endsWith('@g.us');
  const IM = proto.Message.InteractiveMessage;

  const sections = [
    {
      title: '📂 CATEGORÍAS',
      rows: groups.slice(0, 10).map((g) => ({
        header: '',
        title: clip(g.title, 24),
        description: clip(
          `${g.list.length} comandos · ${g.desc || 'Toca para abrir'}`,
          72
        ),
        id: `${prefix}menu ${g.key}`,
      })),
    },
  ];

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

  // Preparar imagen
  let imageMessage = null;

  if (imageUrl) {
    try {
      const media = await prepareWAMessageMedia(
        { image: { url: imageUrl } },
        {
          upload: sock.waUploadToServer,
        }
      );

      imageMessage = media.imageMessage;

    } catch (err) {
      console.error(
        '[MENU] Error preparando imagen:',
        err.message
      );
    }
  }

  // Encabezado con imagen
  const header = imageMessage
    ? IM.Header.create({
        title: footerText,
        subtitle: 'Menú principal',
        hasMediaAttachment: true,
        imageMessage,
      })
    : IM.Header.create({
        title: footerText,
        subtitle: 'Menú principal',
        hasMediaAttachment: false,
      });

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
              text: 'SPECTER-BOT • Selecciona una opción',
            }),

            header,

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
  aliases: ['help', 'ayuda', 'comandos'],
  description: 'Menú con imagen y categorías interactivas',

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
    const groups = buildGroups(commands, isOwner);
    const arg = args.join(' ').trim();

    const mentions = [
      `${senderNumber}@s.whatsapp.net`,
    ];

    // ======================================
    // UNA CATEGORÍA O TODO
    // ======================================

    if (arg) {
      if (/^(todo|todos|all|completo)$/i.test(arg)) {
        const all = groups
          .map((g, i) => buildDetail(g, i, prefix))
          .join('\n\n');

        return sock.sendMessage(
          from,
          { text: all },
          { quoted: msg }
        );
      }

      const group = findGroup(groups, arg);

      if (!group) {
        const list = groups
          .map((g, i) => `${i + 1}. ${g.title}`)
          .join('\n');

        return sock.sendMessage(
          from,
          {
            text:
              `⚠️ No encontré la categoría *${clip(arg, 30)}* ` +
              `(o no tienes permiso para verla).\n\n` +
              `📂 *Categorías:*\n${list}\n\n` +
              `Ejemplo: ${prefix}menu descargas`,
          },
          { quoted: msg }
        );
      }

      return sock.sendMessage(
        from,
        {
          text: buildDetail(
            group,
            groups.indexOf(group),
            prefix
          ),
        },
        { quoted: msg }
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

    // Información del usuario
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

    const ownerNumber =
      config.owner && config.owner[0];

    const links = [];

    if (config.links?.channel) {
      links.push({
        text: '📢 Canal',
        url: config.links.channel,
      });
    }

    if (ownerNumber) {
      links.push({
        text: '👑 Owner',
        url: `https://wa.me/${String(ownerNumber).replace(/\D/g, '')}`,
      });
    }

    if (config.links?.group) {
      links.push({
        text: '👥 Grupo',
        url: config.links.group,
      });
    }

    // ======================================
    // TEXTO DEL MENÚ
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

    const menuText =
      `${info}\n\n` +
      `👇 Toca *📂 Ver categorías*, elige una y te mando sus comandos.`;

    // ======================================
    // VIDEO CONFIGURADO
    // ======================================

    let video = null;

    try {
      video = await getMenuVideo(
        config.menuVideo?.waitMs
      );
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
        { quoted: msg }
      ).catch((err) => {
        console.error(
          '[MENU] No pude enviar el video:',
          err.message
        );
      });
    }

    // ======================================
    // MENÚ CON IMAGEN Y BOTONES
    // ======================================

    if (config.menuButtons !== false) {
      try {
        await sendMenuMessage(
          sock,
          from,
          menuText,
          mentions,
          groups,
          prefix,
          links,
          config.botName,
          config.menuImage
        );

        return;

      } catch (err) {
        console.error(
          '[MENU] Error enviando menú interactivo:',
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
      { quoted: msg }
    );
  },
};
