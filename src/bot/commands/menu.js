const { proto, generateWAMessageFromContent, prepareWAMessageMedia } = require('@whiskeysockets/baileys');
const { runtime } = require('../../utils/helpers');

// Comandos internos que no se muestran
const HIDDEN = ['ytget'];

// Zona horaria de la fecha del menú (cámbiala con BOT_TIMEZONE, por ejemplo America/Mexico_City)
const TIMEZONE = process.env.BOT_TIMEZONE || 'America/Lima';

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
// ==========================================
// CATEGORÍAS DEL MENÚ
//  - key:  palabra que se manda al tocar la fila (".menu descargas")
//  - desc: descripción que se ve debajo del nombre
// Los comandos que no estén aquí aparecen solos en "📦 Otros".
// ==========================================

const CATEGORIES = [
  {
    key: 'usuario',
    title: '👤 Usuario',
    desc: 'Tu perfil, registro y sub-bot',
    commands: ['menu', 'ping', 'register', 'myid', 'owner', 'perfil', 'bots', 'subbots', 'code', 'delcode'],
  },
  {
    key: 'descargas',
    title: '📥 Descargas',
    desc: 'Videos, música y archivos de internet',
    commands: ['tiktok', 'mediafire', 'gdrive', 'facebook', 'spotify', 'play', 'ytmp3', 'ytmp4', 'githup'],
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
    key: 'economia',
    title: '💰 Economía y juegos',
    desc: 'Soles, banco, minería y juegos',
    commands: ['dayli', 'agarrar', 'depositar', 'retirar', 'minar', 'robar', 'crime', 'ruleta', 'top', 'serpiente'],
  },
  {
    key: 'grupos',
    title: '🛡️ Grupos (admins)',
    desc: 'Moderación y control del grupo',
    commands: [
      'open', 'close', 'kick', 'promote', 'demote', 'ban', 'unban', 'war', 'unwar',
      'antilink', 'antispam', 'antixxx', 'welcome', 'tema', 'reactkick', 'kickall',
      'tagall', 'tag', 'fantasmas', 'maletin',
    ],
  },
  {
    key: 'owner',
    title: '👑 Owner',
    desc: 'Solo para los dueños del bot',
    ownerOnly: true,
    commands: [
      'addowner', 'delowner', 'addprem', 'delprem', 'estado', 'rstc',
      'canals', 'tv2', 'antikudeta', 'setsaludo', 'setmenuvideo', 'quien', 'ytdiag',
    ],
  },
];
// ==========================================
// DESCRIPCIONES CORTAS Y ALIAS QUE SE MUESTRAN
//  - "{p}" se cambia por el prefijo que use la persona.
//  - Si un comando no está aquí, se usa su descripción acortada y sus 2 primeros alias.
// ==========================================
const SHORT = {
  menu: 'Menú con imagen',
  ping: 'Velocidad del bot',
  register: '{p}register nom.edad',
  myid: 'Tu ID',
  owner: 'Contacto del dueño',
  perfil: 'Tu perfil y economía',
  bots: 'Bot principal y estado',
  subbots: 'Sub-bots conectados',
  code: 'Vincular tu sub-bot',
  delcode: 'Borra tu sub-bot',

  tiktok: 'Videos y música de TikTok',
  mediafire: 'Archivos de MediaFire',
  gdrive: 'Archivos de Google Drive',
  facebook: 'Videos de Facebook',
  spotify: 'Canciones de Spotify',
  play: 'Busca música y videos',
  ytmp3: 'Audio de YouTube',
  ytmp4: 'Video de YouTube',
  githup: 'Repositorios de GitHub',

  s: 'Sticker de foto o video',
  saudio: 'Sticker con audio',
  hd: 'Mejora la calidad de fotos',
  txtcanva: 'Texto a imagen',
  logo: 'Póster con tu foto',
  fakellamada: 'Llamada falsa (broma)',
  audio: 'Texto a nota de voz',
  crear: 'Crea archivos txt, html...',

  toimg: 'Sticker a foto',
  tovid: 'Sticker a video',

  ver: 'Revela un ver una vez',
  freefire: 'Perfil de Free Fire',
  reactch: 'Reacciona en un canal',

  ia: 'IA sin comandos (on/off)',
  iaactua: 'Cómo responde la IA',
  saludo: 'Audio al decir hola',

  dayli: 'Bono diario en soles',
  agarrar: 'Agarra el maletín',
  depositar: 'Guarda soles en el banco',
  retirar: 'Saca soles del banco',
  minar: 'Mina y gana soles',
  robar: 'Roba soles a alguien',
  crime: 'Arriesga y gana soles',
  ruleta: 'Apuesta a la ruleta',
  top: 'Los más ricos',
  serpiente: 'Juego de la serpiente',

  open: 'Abre el grupo',
  close: 'Cierra el grupo',
  kick: 'Expulsa a un usuario',
  promote: 'Da admin',
  demote: 'Quita el admin',
  ban: 'Banea (permanente o 2h)',
  unban: 'Quita el ban',
  war: 'Pone una advertencia',
  unwar: 'Quita advertencias',
  antilink: 'Borra links (on/off)',
  antispam: 'Frena el spam (on/off)',
  antixxx: 'Borra contenido adulto',
  welcome: 'Bienvenida y despedida',
  tema: 'Color o fondo del grupo',
  reactkick: 'Expulsa con 🦶 (on/off)',
  kickall: 'Expulsa a todos (confirma)',
  tagall: 'Menciona a todos',
  tag: 'Aviso oculto a todos',
  fantasmas: 'Quién no escribe',
  maletin: 'Maletines (on/off)',

  addowner: 'Agrega un owner',
  delowner: 'Quita un owner',
  addprem: 'Agrega un premium',
  delprem: 'Quita un premium',
  estado: 'Sube estado al grupo',
  rstc: 'Reacciones con sticker',
  canals: 'Sticker con audio al canal',
  tv2: 'Texto de ver una vez',
  antikudeta: 'Protege contra expulsiones',
  setsaludo: 'Audio del saludo',
  setmenuvideo: 'Foto o video del menú',
  quien: 'Diagnóstico de menciones',
  ytdiag: 'Diagnóstico de YouTube',
};

// Alias que se muestran junto al comando (si no está aquí, se muestran los 2 primeros)
const ALIASES = {
  menu: ['help'],
  ping: ['p'],
  register: ['reg'],
  myid: ['id', 'miid'],
  owner: ['creador'],
  code: ['jadibot'],
  delcode: ['delsub'],
};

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

// Si una promesa tarda más de "ms", se da por fallida (así nada deja el menú colgado)
function withTimeout(promise, ms, label) {
  let timer;
  const limit = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} tardó más de ${Math.round(ms / 1000)} s`)), ms);
  });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

// Carga un archivo opcional; si no existe o falla, devuelve null (el menú sigue igual)
function optional(path) {
  try {
    return require(path);
  } catch (err) {
    console.error(`[MENU] No se pudo cargar ${path}:`, err.message);
    return null;
  }
}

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

// Descripción corta de un comando
function shortDesc(c, prefix) {
  let d = SHORT[c.name] || c.short;
  if (!d) {
    d = String(c.description || 'Sin descripción');
    d = d.split(/[:(]/)[0].trim() || d;
  }
  return clip(d.replace(/\{p\}/g, prefix), 40);
}

// ".menu / .help"
function nameLine(c, prefix) {
  const al = ALIASES[c.name] || (c.aliases || []).slice(0, 2);
  return [c.name, ...al].map((n) => prefix + n).join(' / ');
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

    if (list.length) groups.push({ key: cat.key, title: cat.title, desc: cat.desc, list });
  }

  // Comandos nuevos que no estén en ninguna categoría
  const others = [...byName.values()]
    .filter((c) => !used.has(c.name))
    .filter((c) => isOwner || !c.ownerOnly)
    .sort((a, b) => a.name.localeCompare(b.name));

  if (others.length) {
    groups.push({ key: 'otros', title: '📦 Otros', desc: 'Comandos sin categoría', list: others });
  }

  return groups;
}

// Busca una categoría por número, clave o nombre (2 · descargas · grupos...)
function findGroup(groups, arg) {
  const q = norm(arg);
  if (!q) return null;
  if (/^\d+$/.test(q)) return groups[Number(q) - 1] || null;

  return (
    groups.find((g) => g.key === q) ||
    groups.find((g) => norm(g.title) === q) ||
    groups.find((g) => norm(g.title).startsWith(q)) ||
    groups.find((g) => norm(g.title).includes(q)) ||
    null
  );
}

// ==========================================
// TEXTOS
// ==========================================

// Los comandos de UNA categoría (al tocar una fila, o con ".menu descargas" / ".menu all")
function buildDetail(group, index, prefix) {
  const boxes = group.list
    .map((c) => {
      const t = tags(c);
      return (
`╭━━━━━━━━━━━━━━━━━━╮
┃ ➤ ${nameLine(c, prefix)}${t ? ' ' + t : ''}
┃    ${shortDesc(c, prefix)}
╰━━━━━━━━━━━━━━━━━━╯`
      );
    })
    .join('\n');

  return (
`╭━━━━━━━━━━━━━━━━━━╮
┃ ${smallCaps(group.title)}
╰━━━━━━━━━━━━━━━━━━╯
${group.desc ? `_${group.desc}_\n` : ''}
📚 *Comandos: ${group.list.length}*
${boxes}
${LEGEND}
💡 Volver al menú: *${prefix}menu*`
  );
}

// Lista corta de categorías (solo nombres), para cuando no hay botones
function categoryList(groups, prefix) {
  const lines = groups.map((g, i) => `${i + 1}. ${g.title} (${g.list.length})`).join('\n');
  return (
`📂 *CATEGORÍAS*
${lines}

💡 Ver una categoría: *${prefix}menu <nombre>*
   Ejemplo: ${prefix}menu descargas
📖 Todos los comandos: *${prefix}menu all*
${LEGEND}`
  );
}

// ==========================================
// MENSAJE PRINCIPAL: foto o video + información + botones (todo en UNO)
// Al tocar una fila de la lista, el bot recibe ".menu <categoría>" y manda sus comandos.
// ==========================================

async function sendMenuMessage(sock, from, o) {
  const isGroup = from.endsWith('@g.us');
  const IM = proto.Message.InteractiveMessage;

  // Encabezado: foto o video (si hay) + título
  let header = IM.Header.create({ title: o.title, subtitle: o.subtitle, hasMediaAttachment: false });

  if (o.media) {
    const up = { upload: sock.waUploadToServer };
    if (o.media.kind === 'video') {
      const p = await prepareWAMessageMedia({ video: o.media.buf, gifPlayback: true }, up);
      header = IM.Header.create({
        title: o.title,
        subtitle: o.subtitle,
        hasMediaAttachment: true,
        videoMessage: p.videoMessage,
      });
    } else {
      const p = await prepareWAMessageMedia({ image: o.media.buf }, up);
      header = IM.Header.create({
        title: o.title,
        subtitle: o.subtitle,
        hasMediaAttachment: true,
        imageMessage: p.imageMessage,
      });
    }
  }

  const sections = [
    {
      title: '📂 CATEGORÍAS',
      rows: o.groups.slice(0, 10).map((g) => ({
        header: '',
        title: clip(g.title, 24),
        description: clip(`${g.list.length} comandos · ${g.desc || 'Toca para abrir'}`, 72),
        id: `${o.prefix}menu ${g.key}`,
      })),
    },
  ];

  const buttons = [
    { name: 'single_select', buttonParamsJson: JSON.stringify({ title: '📂 Ver categorías pruebas dmfkfm', sections }) },
    ...o.links.map((b) => ({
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
            body: IM.Body.create({ text: o.text }),
            footer: IM.Footer.create({ text: o.footer }),
            header,
            nativeFlowMessage: IM.NativeFlowMessage.create({ buttons }),
            contextInfo: { mentionedJid: o.mentions },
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
  description: 'Menú principal con botones: menu, menu descargas, menu all',

  async run({ sock, msg, from, args, prefix, commands, config, isOwner, user, senderNumber }) {
    const groups = buildGroups(commands, isOwner);
    const arg = args.join(' ').trim();
    const mentions = [`${senderNumber}@s.whatsapp.net`];

    // ---------- ".menu all": todos los comandos ----------
    // ---------- ".menu descargas" / ".menu 2": una categoría ----------
    if (arg) {
      if (/^(all|todo|todos|completo)$/i.test(arg)) {
        const all = groups.map((g, i) => buildDetail(g, i, prefix)).join('\n\n');
        return sock.sendMessage(from, { text: all }, { quoted: msg });
      }

      const group = findGroup(groups, arg);
      if (!group) {
        const list = groups.map((g, i) => `${i + 1}. ${g.title}`).join('\n');
        return sock.sendMessage(
          from,
          { text: `⚠️ No encontré la categoría *${clip(arg, 30)}* (o no tienes permiso para verla).\n\n📂 *Categorías:*\n${list}\n\nEjemplo: ${prefix}menu descargas` },
          { quoted: msg }
        );
      }

      return sock.sendMessage(
        from,
        { text: buildDetail(group, groups.indexOf(group), prefix) },
        { quoted: msg }
      );
    }

    // ---------- Menú principal ----------

    // PASO 1: reacción con el sticker (si no se puede, emoji). Nunca frena el menú.
    try {
      const st = optional('../../utils/stickerReact');
      let reacted = false;
      if (st && typeof st.reactWithSticker === 'function') {
        reacted = await withTimeout(st.reactWithSticker(sock, msg, 1), 4000, 'La reacción con sticker');
      }
      if (!reacted) {
        await withTimeout(sock.sendMessage(from, { react: { text: '📜', key: msg.key } }), 4000, 'La reacción');
      }
    } catch (err) {
      console.error('[MENU] Reacción omitida:', err.message);
      await sock.sendMessage(from, { react: { text: '📜', key: msg.key } }).catch(() => {});
    }

    // Datos del menú
    const total = groups.reduce((n, g) => n + g.list.length, 0);
    const rango = isOwner ? '👑 Owner' : user.premium ? '💎 Premium' : '👤 Usuario';
    const nombre = user.registered ? user.name : 'Sin registrar';

    // Links: canal, owner y grupo
    const linksCfg = (config && config.links) || {};
    const ownerNumber = config.owner && config.owner[0];
    const links = [];
    if (linksCfg.channel) links.push({ text: '📢 Canal', url: linksCfg.channel });
    if (ownerNumber) links.push({ text: '👑 Owner', url: `https://wa.me/${ownerNumber}` });
    if (linksCfg.group) links.push({ text: '👥 Grupo', url: linksCfg.group });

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

    // PASO 2: foto o video del menú. Es opcional: si no hay, no es válido o falla, se ignora.
    let media = null;
    try {
      const mm = optional('../../utils/menuMedia');
      if (mm && mm.getMenuMediaUrl && mm.getMenuMediaUrl()) {
        const wait = Math.min(Number((config.menuVideo || {}).waitMs) || 6000, 6000);
        media = await mm.getMenuMedia(wait);
      }
    } catch (err) {
      console.error('[MENU] Foto o video omitido:', err.message);
    }

    // PASO 3: UN solo mensaje con la foto o video, la información y los botones.
    if (config.menuButtons) {
      const base = {
        title: config.botName,
        subtitle: 'Menú principal',
        text: `${info}\n\n👇 Toca *📂 Ver categorías*, elige una y te mando sus comandos.`,
        footer: `${config.botName} • Selecciona una opción`,
        mentions,
        groups,
        prefix,
        links,
      };

      // Primero con la foto o video; si eso falla, el mismo mensaje sin imagen
      for (const m of media ? [media, null] : [null]) {
        try {
          await withTimeout(sendMenuMessage(sock, from, { ...base, media: m }), 25000, 'El envío del menú');
          return;
        } catch (err) {
          console.error(`[MENU] No se pudo enviar el menú con botones${m ? ' (con imagen)' : ''}:`, err.message);
        }
      }
    }

    // PASO 4 (respaldo): sin botones o si fallaron. Información + lista corta de categorías.
    let extra = categoryList(groups, prefix);
    if (links.length) extra += '\n\n🔗 *Enlaces*\n' + links.map((l) => `${l.text}: ${l.url}`).join('\n');

    try {
      if (media) {
        // La foto o el video llevan solo la información; las categorías van en un segundo mensaje
        await sock.sendMessage(
          from,
          media.kind === 'video'
            ? { video: media.buf, mimetype: 'video/mp4', gifPlayback: true, caption: info, mentions }
            : { image: media.buf, caption: info, mentions },
          { quoted: msg }
        );
        await sock.sendMessage(from, { text: extra });
      } else {
        await sock.sendMessage(from, { text: `${info}\n\n${extra}`, mentions }, { quoted: msg });
      }
    } catch (err) {
      console.error('[MENU] No pude enviar el respaldo con imagen, mando solo texto:', err.message);
      await sock
        .sendMessage(from, { text: `${info}\n\n${extra}`, mentions }, { quoted: msg })
        .catch((e) => console.error('[MENU] Tampoco salió el texto:', e.message));
    }
  },
};
