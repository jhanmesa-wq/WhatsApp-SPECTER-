const { proto, generateWAMessageFromContent } = require('@whiskeysockets/baileys');
const { runtime } = require('../../utils/helpers');
const { reactWithSticker } = require('../../utils/stickerReact');
const { getMenuVideo } = require('../../utils/menuVideo');

// Comandos internos que no se muestran
const HIDDEN = ['ytget'];

// Zona horaria de la fecha del menú (cámbiala con BOT_TIMEZONE, por ejemplo America/Mexico_City)
const TIMEZONE = process.env.BOT_TIMEZONE || 'America/Lima';

// ==========================================
// CATEGORÍAS DEL MENÚ
// Los comandos que no estén aquí aparecen solos en "📦 Otros".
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
    commands: ['snake'],
  },
  {
    title: '🛡️ Grupos (admins)',
    commands: [
      'open', 'close', 'kick', 'ban', 'unban', 'war', 'unwar',
      'antilink', 'antispam', 'antixxx', 'welcome', 'tema', 'reactkick', 'kickall',
      'tagall', 'tag', 'fantasmas',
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

const clip = (s, n) => (String(s).length > n ? String(s).slice(0, n - 1) + '…' : String(s));

// Sin acentos, sin emojis y en minúsculas (para buscar categorías por nombre)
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
    if (!HIDDEN.includes(c.name)) byName.set(c.name, c);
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

    if (list.length) groups.push({ title: cat.title, list });
  }

  // Comandos nuevos que no estén en ninguna categoría
  const others = [...byName.values()]
    .filter((c) => !used.has(c.name))
    .filter((c) => isOwner || !c.ownerOnly)
    .sort((a, b) => a.name.localeCompare(b.name));

  if (others.length) groups.push({ title: '📦 Otros', list: others });

  return groups;
}

// Busca una categoría por número (1, 2...) o por nombre (descargas, grupos...)
function findGroup(groups, arg) {
  const q = norm(arg);
  if (!q) return null;
  if (/^\d+$/.test(q)) return groups[Number(q) - 1] || null;

  return (
    groups.find((g) => norm(g.title) === q) ||
    groups.find((g) => norm(g.title).startsWith(q)) ||
    groups.find((g) => norm(g.title).includes(q)) ||
    null
  );
}

// ==========================================
// TEXTOS
// ==========================================

// Menú principal: todas las categorías con sus comandos (compacto)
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

// Una categoría con descripción y alias de cada comando
function buildDetail(group, index, prefix) {
  const lines = group.list
    .map((c) => {
      const t = tags(c);
      let out = `│ ➤ ${prefix}${c.name}${t ? ' ' + t : ''}\n│    ${c.description || 'Sin descripción'}`;
      const al = (c.aliases || []).slice(0, 4);
      if (al.length) out += `\n│    ↳ ${al.map((a) => prefix + a).join('  ')}`;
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

function footer(prefix) {
  return (
`👑 owner  💎 premium  👥 grupos  🛡️ admins

💡 Ver una categoría: *${prefix}menu <número o nombre>*
   Ejemplo: ${prefix}menu 2  ·  ${prefix}menu descargas
📖 Todo con descripciones: *${prefix}menu todo*`
  );
}

// ==========================================
// LISTA DESPLEGABLE (solo si MENU_BUTTONS=true)
// Cada fila manda un comando normal: ".menu 3"
// ==========================================

async function sendWithButtons(sock, from, text, mentions, groups, prefix, links, footerText) {
  const isGroup = from.endsWith('@g.us');
  const IM = proto.Message.InteractiveMessage;

  const sections = [
    {
      title: '📂 CATEGORÍAS',
      rows: groups.slice(0, 10).map((g, i) => ({
        header: '',
        title: clip(g.title, 24),
        description: clip(`${g.list.length} comandos · toca para abrir`, 72),
        id: `${prefix}menu ${i + 1}`,
      })),
    },
    {
      title: '⚡ ATAJOS',
      rows: [
        {
          header: '',
          title: 'Ver todo',
          description: 'Todos los comandos con descripción',
          id: `${prefix}menu todo`,
        },
      ],
    },
  ];

  const buttons = [
    { name: 'single_select', buttonParamsJson: JSON.stringify({ title: '📂 Elegir categoría', sections }) },
    ...links.map((b) => ({
      name: 'cta_url',
      buttonParamsJson: JSON.stringify({ display_text: b.text, url: b.url, merchant_url: b.url }),
    })),
  ];

  const content = generateWAMessageFromContent(
    from,
    {
      viewOnceMessage: {
        message: {
          messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 },
          interactiveMessage: IM.create({
            body: IM.Body.create({ text }),
            footer: IM.Footer.create({ text: footerText }),
            header: IM.Header.create({ title: '', subtitle: '', hasMediaAttachment: false }),
            nativeFlowMessage: IM.NativeFlowMessage.create({ buttons }),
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

// ==========================================
// COMANDO MENU
// ==========================================

module.exports = {
  name: 'menu',
  aliases: ['help', 'ayuda', 'comandos'],
  description: 'Menú de comandos por categorías: menu, menu 2, menu descargas, menu todo',

  async run({ sock, msg, from, args, prefix, commands, config, isOwner, user, senderNumber }) {
    const groups = buildGroups(commands, isOwner);
    const arg = args.join(' ').trim();
    const mentions = [`${senderNumber}@s.whatsapp.net`];

    // ---------- Una categoría (menu 2 / menu descargas) o todo (menu todo) ----------
    if (arg) {
      if (/^(todo|todos|all|completo)$/i.test(arg)) {
        const all = groups.map((g, i) => buildDetail(g, i, prefix)).join('\n\n');
        return sock.sendMessage(from, { text: `${all}\n\n${footer(prefix)}` }, { quoted: msg });
      }

      const group = findGroup(groups, arg);
      if (!group) {
        const list = groups.map((g, i) => `${i + 1}. ${g.title}`).join('\n');
        return sock.sendMessage(
          from,
          { text: `⚠️ No encontré la categoría *${clip(arg, 30)}*.\n\n📂 *Categorías:*\n${list}\n\nEjemplo: ${prefix}menu 2` },
          { quoted: msg }
        );
      }

      const index = groups.indexOf(group);
      return sock.sendMessage(
        from,
        { text: `${buildDetail(group, index, prefix)}\n\n💡 Volver al menú: *${prefix}menu*` },
        { quoted: msg }
      );
    }

    // ---------- Menú principal ----------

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

    const total = groups.reduce((n, g) => n + g.list.length, 0);
    const rango = isOwner ? '👑 Owner' : user.premium ? '💎 Premium' : '👤 Usuario';
    const nombre = user.registered ? user.name : 'Sin registrar';

    // Links: canal, owner y grupo
    const ownerNumber = config.owner[0];
    const links = [];
    if (config.links.channel) links.push({ text: '📢 Canal', url: config.links.channel });
    if (ownerNumber) links.push({ text: '👑 Owner', url: `https://wa.me/${ownerNumber}` });
    if (config.links.group) links.push({ text: '👥 Grupo', url: config.links.group });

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

    let menuText = `${buildOverview(groups, prefix)}\n\n${footer(prefix)}`;
    if (links.length) {
      menuText += '\n\n🔗 *Enlaces*\n' + links.map((l) => `${l.text}: ${l.url}`).join('\n');
    }

    // 2) Video pequeño del menú (si hay uno configurado y está listo)
    let video = null;
    try {
      video = await getMenuVideo(config.menuVideo.waitMs);
    } catch (err) {
      console.error('[MENU] Error con el video:', err.message);
    }

    let sentVideo = false;
    if (video) {
      try {
        await sock.sendMessage(
          from,
          { video, mimetype: 'video/mp4', gifPlayback: true, caption: info, mentions },
          { quoted: msg }
        );
        sentVideo = true;
      } catch (err) {
        console.error('[MENU] No pude enviar el video:', err.message);
      }
    }

    // 3) El menú SIEMPRE sale como texto (así nunca se queda solo la reacción)
    if (sentVideo) {
      await sock.sendMessage(from, { text: menuText, mentions });
    } else {
      await sock.sendMessage(from, { text: `${info}\n\n${menuText}`, mentions }, { quoted: msg });
    }

    // 4) Opcional: lista desplegable de categorías y botones de link (MENU_BUTTONS=true)
    if (config.menuButtons) {
      try {
        await sendWithButtons(
          sock, from,
          '📂 Atajos: toca *Elegir categoría* para abrirla 👇',
          mentions, groups, prefix, links, config.botName
        );
      } catch (err) {
        console.error('[MENU] No se pudo enviar la lista desplegable:', err.message);
      }
    }
  },
};
