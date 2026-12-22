require('dotenv').config();
// Deja solo el dominio de la API (quita rutas, "/" final, y agrega https:// si falta)
function apiOrigin(raw) {
  let s = String(raw || '').trim();
  if (!s) return '';
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  try {
    return new URL(s).origin;
  } catch {
    return '';
  }
}
const ownerNumber = String(process.env.OWNER_NUMBER || '').replace(/\D/g, '');

module.exports = {
  role: process.env.BOT_ROLE === 'child' ? 'child' : 'hub',
  pairNumber: String(process.env.PAIR_NUMBER || '').replace(/\D/g, ''),
  publicUrl: process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || '',
  antiCall: { notify: true },
  fleet: {
    max: Number(process.env.FLEET_MAX) || 10,
    renderApiKey: process.env.RENDER_API_KEY || '',
    ownerId: process.env.RENDER_OWNER_ID || '',
    repo: process.env.RENDER_REPO || '',
    branch: process.env.RENDER_BRANCH || 'main',
    plan: process.env.RENDER_PLAN || 'free',
    region: process.env.RENDER_REGION || 'oregon',
    accessKey: process.env.FLEET_ACCESS_KEY || '',
    hubUrl: String(process.env.HUB_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/+$/, ''),
    hubToken: process.env.HUB_TOKEN || '',
  },
  botName: process.env.BOT_NAME || 'YUJI ITADORI',
  // API propia de descargas de YouTube (servicio aparte en Render)
  ytdl: {
    url: apiOrigin(process.env.YTDL_API_URL),
    key: process.env.YTDL_API_KEY || 'EBqzkG9w5pk58EQxuYqE',
    timeoutMs: 200 * 1000,
  },
    // Maletín (aparece solo en grupos con ".maletin on")
  maletin: {
    everyMs: 20 * 60 * 1000,   // cada 20 minutos
    jitterMs: 60 * 1000,       // ±1 minuto al azar (para que no sea exacto)
    expireMs: 3 * 60 * 1000,   // vence a los 3 minutos
    min: 10000,
    max: 60000,
    step: 500,                 // montos redondeados (ej. 45,000)
  },
  // Prefijos aceptados
  prefix: ['.', '*', '/', '!', '#', ',', "'", ';', ':', '+'],
  // ID del canal donde .canals publica (termina en @newsletter)
  channelJid: process.env.CHANNEL_JID || '',
  // Expulsar reaccionando a un mensaje (solo en grupos con ".reactkick on")
  reactKick: {
    emojis: ['⚠️', '☠️', '👢'],
  },
  visual: {
    backgroundUrl: 'https://files.catbox.moe/08wnwl.jpg',
    titleImageUrl: 'https://files.catbox.moe/86pdlo.png',
  },
    // 'commands' = la lista desplegable trae todos los comandos | 'categories' = solo las categorías
  menuDropdown: process.env.MENU_DROPDOWN === 'categories' ? 'categories' : 'commands',
    // Plan B: IDs LID del owner (separados por coma). Solo si el bot no logra resolverlo solo.
  ownerLids: String(process.env.OWNER_LID || '')
    .split(',')
    .map((x) => x.replace(/\D/g, ''))
    .filter(Boolean),
  // Anti-kudeta (solo en grupos con ".antikudeta on")
  antiKudeta: {
    windowMs: 10 * 1000,
    // true = si hay 2 acciones hostiles seguidas, también quita el admin a los demás admins
    demoteOthers: false,
  },
  // Video del menú (se configura con .setmenuvideo <link>)
  menuVideo: {
    url: process.env.MENU_VIDEO_URL || '',
    width: 320,          // ancho en píxeles (más bajo = se ve más pequeño)
    maxSeconds: 8,       // se usan los primeros segundos del video
    maxInputMb: 30,      // tamaño máximo del archivo original
    waitMs: 12000,       // si tarda más en prepararse, el menú sale sin video
  },
  // .kickall
  kickall: {
    batchSize: 5,               // personas por tanda
    pauseMs: [2500, 5000],      // pausa aleatoria entre tandas
    confirmMs: 60 * 1000,       // tiempo para confirmar
    max: 1000,                  // máximo por ejecución
  },
  // Datos que llevan los stickers que crea el bot
  sticker: {
    packname: process.env.STICKER_PACK || 'SPECTER',
    author: process.env.STICKER_AUTHOR || 'Bot',
  },
  ai: {
  apiKey: process.env.GEMINI_API_KEY || '',
  model: 'gemini-3.5-flash-lite',
  groupMode: process.env.AI_GROUP_MODE || 'all',
  maxTokens: 2048,
  maxTokens: 2048,
  dailyLimit: 50,
  historyTurns: 10,
  basePrompt: 'Eres un asistente inteligente, útil y conversacional. Responde en español.'
},
  
  // Respuesta de audio a "hola" / "hl" (.saludo on)
  greeting: {
    audioUrl: process.env.GREETING_AUDIO_URL || '',
    chatCooldownMs: 20 * 1000,
    userCooldownMs: 60 * 1000,
  },
  // .play / YouTube
  youtube: {
    apiKey: process.env.YT_API_KEY || 'dfcb6d76f2f6a9894gjkege8a4ab232222',
    maxMinutes: 20,
    videoQuality: '360',
    maxFileMb: 64,
    tokenTtlMs: 10 * 60 * 1000,
  },

  // .fantasmas
  inactive: { days: 10, maxListed: 100 },

  // .tag y .tagall
  tags: { cooldownMs: 30 * 1000 },

  // .audio
  tts: { maxChars: 200 },
  // Advertencias: al pasar de este número, ban permanente
  war: { maxWarns: 3 },

  // Ban temporal: máximo de días permitido
  ban: { maxDays: 30 },
  // Owner principal (viene del .env y no se puede quitar con .delowner).
  // Los que agregues con .addowner se guardan en la base de datos.
  owner: ownerNumber ? [ownerNumber] : [],
  ownerName: 'Owner',

  // ID del grupo oficial (ejemplo: 120363000000000000@g.us)
  GROUP_ID: process.env.GROUP_ID || '',

  // Web
  port: Number(process.env.PORT) || 3000,
  panelKey: process.env.PANEL_KEY || '',

  // Solo se usa si NO hay MONGO_URI (modo archivos, por ejemplo para pruebas en Termux)
  sessionDir: process.env.SESSION_DIR || 'sessions',

  // MongoDB
  mongo: {
    uri: process.env.MONGO_URI || '',
    dbName: process.env.MONGO_DB || '',
  },

  // Links del menú
  links: {
    channel: process.env.CHANNEL_URL || '',
    group: process.env.GROUP_URL || '',
  },
  // true = intenta mandar botones; false = links como texto
  menuButtons: process.env.MENU_BUTTONS !== 'false',

  // Moderación
  moderation: {
    // 'invites' = solo links de grupos de WhatsApp | 'all' = cualquier link
    antilinkMode: 'invites',
    // true = además de borrar el mensaje, expulsa al usuario
    antilinkKick: true,
    antispam: {
      maxRepeats: 10,        // se activa al pasar de 10 mensajes repetidos
      windowMs: 60 * 1000,   // los repetidos deben ocurrir dentro de este tiempo
      closeMs: 20 * 1000,    // tiempo que el grupo queda cerrado
      ignoreAdmins: true,
    },
  },

  // Bienvenida / despedida
  welcome: {
    imageFormat: 'png', // 'png' o 'webp'
    maxPerEvent: 5,     // máximo de mensajes cuando entran muchos a la vez
    welcomeText:
      '👋 *¡Bienvenido/a!*\n\nHola {user}, te damos la bienvenida a *{group}* 🎉\nAhora somos *{count}* miembros.\n\n📜 Respeta las reglas y disfruta del grupo.',
    byeText:
      '👋 *Hasta pronto*\n\n{user} salió de *{group}*.\nAhora somos *{count}* miembros.',
  },

  // Calentamiento: tras conectar, el bot no hace tareas "pesadas" por su cuenta durante este tiempo
  warmup: {
    viewOnceMs: 10 * 60 * 1000,
    viewOnceJitter: [2000, 7000],
  },

  // Comportamiento "humano"
  human: {
    maxMessageAgeSec: 30,
    userCooldownMs: 500,
    readDelay: [600, 1800],
    typingPerChar: [25, 55],
    typingMin: 700,
    typingMax: 4000,
    queueGap: [900, 2200],
  },
    // Sub-bots (.code)
  subbots: {
    enabled: process.env.SUBBOTS !== 'false',
    max: Number(process.env.SUBBOTS_MAX) || 10,   // máximo de sub-bots a la vez
    cooldownMs: 60 * 1000,                       // 1 código por minuto por número
    maxPerHour: 3,                               // máximo de códigos por hora por número
    linkTimeoutMs: 3 * 60 * 1000,                // si no se vincula en 3 min, se limpia
    // true = si piden el código en un grupo, se manda por privado
    codeInPrivateWhenGroup: process.env.CODE_PRIVATE === 'true',
  },
    // Economía (moneda: soles)
  economy: {
    cooldownMs: 7 * 60 * 1000,         // espera de minar, robar, crime y ruleta
    dailyFirst: 15000,                 // bono del primer día
    dailyNext: 10000,                  // bono de los días siguientes
    minar: [300, 1200],
    crime: { chance: 0.5, win: [800, 2500], lose: [400, 1200] },
    robar: { chance: 0.45, pct: [0.10, 0.25], cap: 5000, minVictim: 500, fine: [300, 800] },
    ruleta: { min: 100, max: 10000 },
  },
    // .antixxx
  nsfw: {
    minConfidence: Number(process.env.NSFW_MIN) || 0.65,
    // etiquetas que cuentan como contenido adulto o violento (sin acentos y en minúsculas)
    labels: /porn|pornograf|hentai|explicit|nud|xxx|erotic|desnud|gore|sangre|blood|violen|mutil|cadaver|corpse|decapit/i,
    maxPerMinute: 15,                  // archivos analizados por grupo cada minuto
    maxBytes: 5 * 1024 * 1024,         // fotos y stickers más pesados se ignoran
    maxVideoBytes: 12 * 1024 * 1024,   // videos más pesados se ignoran
    maxVideoSeconds: 60,               // videos más largos se ignoran
    videoFrames: 3,                    // fotogramas que se revisan por video
    debug: process.env.NSFW_DEBUG === 'true',
  },
  // Límites para pedir códigos de vinculación
  pairing: {
    cooldownMs: 60 * 1000,
    maxPerHour: 5,
    readyDelay: [2500, 4500],
  },
};
