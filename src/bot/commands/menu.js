const { proto, generateWAMessageFromContent } = require('@whiskeysockets/baileys');
const { runtime } = require('../../utils/helpers');
const { reactWithSticker } = require('../../utils/stickerReact');

// Categorías del menú. Los comandos que no estén aquí caen en "Otros".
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

const clip = (s, n) => (String(s).length > n ? String(s).slice(0, n - 1) + '…' : String(s));

// Ordena los comandos cargados dentro de sus categorías
function buildGroups(commands, isOwner) {
  const byName = new Map();
  for (const c of new Set(commands.values())) byName.set(c.name, c);

  const used = new Set();
  const groups = [];

  for (const cat of CATEGORIES) {
    if (cat.ownerOnly && !isOwner) {
      cat.commands.forEach((n) => used.add(n));
      continue;
    }
    const list = cat.commands.map((n) => byName.get(n)).filter(Boolean);
    list.forEach((c) => used.add(c.name));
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

function tags(c) {
  const t = [];
  if (c.ownerOnly) t.push('👑');
  if (c.premiumOnly) t.push('💎');
  if (c.groupOnly) t.push('👥');
  if (c.adminOnly) t.push('🛡️');
  return t.join('');
}

// Lista desplegable + botones de link, en un solo mensaje
async function sendWithButtons(sock, from, text, mentions, groups, prefix, links, footer) {
  const isGroup = from.endsWith('@g.us');
  const IM = proto.Message.InteractiveMessage;

  const sections = groups.slice(0, 10).map((g) => ({
    title: clip(g.title, 24),
    rows: g.list.map((c) => ({
      header: '',
      title: clip(`${prefix}${c.name}`, 24),
      description: clip(`${tags(c)} ${c.description || 'Sin descripción'}`.trim(), 72),
      id: `${prefix}${c.name}`,
    })),
  }));

  const buttons = [
    {
      name: 'single_select',
      buttonParamsJson: JSON.stringify({ title: '📂 Ver comandos', sections }),
    },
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
            footer: IM.Footer.create({ text: footer }),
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
    const groups = buildGroups(commands, isOwner);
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
│ 🔣 Prefijos: ${config.prefix.join(' ')}
│ 📚 Comandos: ${total}
╰──────────────────`;

    const mentions = [`${senderNumber}@s.whatsapp.net`];

    // Lista desplegable (si está activada). Si falla el envío, cae a texto.
    if (config.menuButtons) {
      try {
        await sendWithButtons(
          sock,
          from,
          `${info}\n\nToca *📂 Ver comandos* y elige una categoría 👇`,
          mentions,
          groups,
          prefix,
          links,
          config.botName
        );
        return;
      } catch (err) {
        console.error('[MENU] No se pudo enviar la lista, uso texto:', err.message);
      }
    }

    // Texto ordenado por categorías
    const body = groups
      .map(
        (g) =>
          `╭─「 *${g.title}* 」\n` +
          g.list.map((c) => `│ ➤ ${prefix}${c.name} ${tags(c)}\n│    ${c.description || 'Sin descripción'}`).join('\n') +
          `\n╰──────────────────`
      )
      .join('\n\n');

    let text = `${info}\n\n${body}\n\n👑 owner  💎 premium  👥 grupos  🛡️ admins`;

    if (links.length) {
      text += '\n\n🔗 *Enlaces*\n' + links.map((l) => `${l.text}: ${l.url}`).join('\n');
    }

    await sock.sendMessage(from, { text, mentions }, { quoted: msg });
  },
};
