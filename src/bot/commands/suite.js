const { getMeta } = require('../../utils/groups');
const { resolveTarget, getContext } = require('../../utils/message');
const { getUser, numberToJid, runtime } = require('../../utils/helpers');
const db = require('../../database/db');
const config = require('../../config');
const { getMedia } = require('../../utils/media');
const { getWarns, clearWarns } = require('../bans');
const { imageToWebp, addExif } = require('../../utils/sticker');

const reply = (sock, from, msg, text, extra = {}) => sock.sendMessage(from, { text, ...extra }, { quoted: msg });
const unique = (a) => [...new Set(a)];
const clampText = (s, max = 3500) => String(s || '').slice(0, max);
const mentionTargets = async (sock, msg, text, from) => {
  const n = await resolveTarget(sock, msg, text, from);
  return n ? { number: n, jid: numberToJid(n) } : null;
};

async function openAI(prompt, system = 'Responde en español, de forma clara y segura.') {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error('Falta OPENAI_API_KEY en las variables de entorno.');
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || 'gpt-4.1-mini',
      messages: [{ role: 'system', content: system }, { role: 'user', content: clampText(prompt, 12000) }],
      temperature: 0.7,
    }),
    signal: AbortSignal.timeout(60000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error?.message || `OpenAI respondió HTTP ${response.status}.`);
  return data.choices?.[0]?.message?.content?.trim() || 'No recibí una respuesta de la IA.';
}

async function callMediaProvider(platform, input) {
  const endpoint = process.env.MEDIA_API_URL;
  if (!endpoint) throw new Error('Este comando necesita configurar MEDIA_API_URL con un proveedor de medios compatible.');
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(process.env.MEDIA_API_KEY ? { Authorization: `Bearer ${process.env.MEDIA_API_KEY}` } : {}),
    },
    body: JSON.stringify({ platform, input }),
    signal: AbortSignal.timeout(60000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Proveedor multimedia HTTP ${response.status}.`);
  if (!data.url) throw new Error('El proveedor no devolvió un enlace de descarga.');
  return data;
}

function getAiSettings(chat) {
  const all = db.get('aiSettings', {});
  return all[chat] || { enabled: false, persona: 'Responde de forma amable, clara y breve.' };
}
function setAiSettings(chat, patch) {
  const all = db.get('aiSettings', {});
  all[chat] = { ...getAiSettings(chat), ...patch };
  db.save('aiSettings');
  return all[chat];
}

async function makeTextImage(text, style = 'brat') {
  const sharp = require('sharp');
  const escaped = String(text).replace(/[&<>\"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '\"': '&quot;', "'": '&apos;' }[c]));
  const bg = style === 'brat' ? '#8bff35' : '#111827';
  const fg = style === 'brat' ? '#111111' : '#ffffff';
  const chars = Array.from(escaped);
  const lines = [];
  while (chars.length) lines.push(chars.splice(0, 16).join(''));
  const visible = lines.slice(0, 7);
  const tspans = visible.map((line, i) => `<tspan x="512" dy="${i === 0 ? 0 : 100}">${line}</tspan>`).join('');
  const firstY = 512 - ((visible.length - 1) * 50);
  const svg = `<svg width="1024" height="1024" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="${bg}"/><text x="512" y="${firstY}" text-anchor="middle" dominant-baseline="middle" font-family="Arial,sans-serif" font-size="82" font-weight="900" fill="${fg}">${tspans}</text></svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

const commands = [
  {
    name: 'perfil', aliases: ['profile'], description: 'Muestra tu perfil y estado',
    async run({ sock, msg, from, senderNumber, user }) {
      const stats = db.get('userStats', {})[senderNumber] || {};
      return reply(sock, from, msg, `👤 *PERFIL SPECTER*\n\nNúmero: ${senderNumber}\nNombre: ${user.name || 'Sin registrar'}\nRango: ${user.premium ? '💎 Premium' : '👤 Usuario'}\nRegistro: ${user.registered ? 'Sí' : 'No'}\nComandos usados: ${stats.commands || 0}`);
    },
  },
  {
    name: 'misdatos', aliases: ['misstats'], description: 'Muestra tus datos registrados',
    async run({ sock, msg, from, senderNumber, user }) {
      return reply(sock, from, msg, `📋 *TUS DATOS*\nNúmero: ${senderNumber}\nNombre: ${user.name || 'Sin registrar'}\nEdad: ${user.age || 'No indicada'}\nPremium: ${user.premium ? 'Sí' : 'No'}\nFecha de registro: ${user.registeredAt || 'Sin registro'}`);
    },
  },
  {
    name: 'rank', aliases: ['nivel'], description: 'Muestra tu nivel de actividad', groupOnly: true,
    async run({ sock, msg, from, senderNumber }) {
      const group = db.get('groupActivity', {})[from] || {};
      const rows = Object.entries(group).sort((a, b) => Number(b[1]) - Number(a[1]));
      const position = rows.findIndex(([n]) => n === senderNumber) + 1;
      return reply(sock, from, msg, `🏅 *RANK DE ACTIVIDAD*\nTu posición aproximada: ${position > 0 ? `#${position}` : 'Sin actividad registrada'}\nParticipantes con actividad: ${rows.length}`);
    },
  },
  {
    name: 'top', aliases: ['topchat'], description: 'Muestra los miembros con actividad más reciente', groupOnly: true,
    async run({ sock, msg, from }) {
      const group = db.get('groupActivity', {})[from] || {};
      const rows = Object.entries(group).sort((a, b) => Number(b[1]) - Number(a[1])).slice(0, 10);
      if (!rows.length) return sock.sendMessage(from, { text: 'Todavía no hay actividad registrada.' });
      const lines = rows.map(([n, t], i) => `${i + 1}. @${String(n).replace(/\D/g, '')} · ${new Date(Number(t)).toLocaleDateString('es-PE')}`);
      return sock.sendMessage(from, { text: `🏆 *TOP 10 ÚLTIMA ACTIVIDAD*\n\n${lines.join('\n')}`, mentions: rows.map(([n]) => numberToJid(n)) });
    },
  },
  {
    name: 'afk', aliases: ['ausente'], description: 'Activa o desactiva tu estado ausente',
    async run({ sock, msg, from, senderNumber, text }) {
      const all = db.get('afkUsers', {});
      const reason = clampText(text || 'Sin especificar', 180);
      all[`${from}:${senderNumber}`] = { reason, since: Date.now() };
      db.save('afkUsers');
      return reply(sock, from, msg, `🌙 Estado ausente activado.\nMotivo: ${reason}\nEnvía ${config.prefix[0]}afk para actualizarlo.`);
    },
  },
  {
    name: 'reportar', aliases: ['bug'], description: 'Envía un reporte al Owner',
    async run({ sock, msg, from, senderNumber, text }) {
      if (!text) return reply(sock, from, msg, 'Escribe el problema que deseas reportar.');
      const owner = config.owner[0];
      if (!owner) return reply(sock, from, msg, 'El Owner no está configurado en OWNER_NUMBER.');
      await sock.sendMessage(numberToJid(owner), { text: `🐞 *REPORTE SPECTER*\nDe: ${senderNumber}\nChat: ${from}\n\n${clampText(text)}` });
      return reply(sock, from, msg, '✅ Tu reporte fue enviado al Owner.');
    },
  },
  {
    name: 'sugerir', aliases: ['suggest'], description: 'Envía una sugerencia al Owner',
    async run({ sock, msg, from, senderNumber, text }) {
      if (!text) return reply(sock, from, msg, 'Escribe tu sugerencia.');
      const owner = config.owner[0];
      if (!owner) return reply(sock, from, msg, 'El Owner no está configurado en OWNER_NUMBER.');
      await sock.sendMessage(numberToJid(owner), { text: `💡 *SUGERENCIA SPECTER*\nDe: ${senderNumber}\n\n${clampText(text)}` });
      return reply(sock, from, msg, '✅ Tu sugerencia fue enviada.');
    },
  },
  {
    name: 'ia', aliases: ['ai'], description: 'Activa o desactiva la IA automática', groupOnly: false, checkAdminWhenGroup: true,
    async run({ sock, msg, from, args, isOwner, isAdmin, isGroup }) {
      if (isGroup && !isOwner && !isAdmin) return reply(sock, from, msg, 'Solo un administrador puede configurar la IA del grupo.');
      const opt = String(args[0] || '').toLowerCase();
      if (!['on', 'off'].includes(opt)) {
        const state = getAiSettings(from).enabled;
        return reply(sock, from, msg, `🤖 IA automática: ${state ? 'ACTIVADA' : 'DESACTIVADA'}\nUsa: ${config.prefix[0]}ia on / ${config.prefix[0]}ia off`);
      }
      setAiSettings(from, { enabled: opt === 'on' });
      return reply(sock, from, msg, `🤖 IA automática ${opt === 'on' ? 'activada' : 'desactivada'}.`);
    },
  },
  {
    name: 'iaactua', aliases: ['iapersona'], description: 'Configura la personalidad de la IA', checkAdminWhenGroup: true,
    async run({ sock, msg, from, text, isOwner, isAdmin, isGroup }) {
      if (isGroup && !isOwner && !isAdmin) return reply(sock, from, msg, 'Solo un administrador puede cambiar la personalidad de la IA.');
      if (!text) return reply(sock, from, msg, `Personalidad actual:\n${getAiSettings(from).persona}\n\nEscribe: ${config.prefix[0]}iaactua responde con tono peruano y de forma breve`);
      setAiSettings(from, { persona: clampText(text, 500) });
      return reply(sock, from, msg, '✅ Personalidad de la IA actualizada.');
    },
  },
  {
    name: 'preguntar', aliases: ['ask'], description: 'Pregunta directamente a la IA',
    async run({ sock, msg, from, text }) {
      if (!text) return reply(sock, from, msg, 'Escribe una pregunta.');
      try { return reply(sock, from, msg, await openAI(text)); }
      catch (e) { return reply(sock, from, msg, `⚠️ ${e.message}`); }
    },
  },
  {
    name: 'resumir', aliases: ['summary'], description: 'Resume un texto con IA',
    async run({ sock, msg, from, text }) {
      if (!text) return reply(sock, from, msg, 'Escribe o pega el texto que deseas resumir.');
      try { return reply(sock, from, msg, await openAI(`Resume este texto en español con puntos clave:\n\n${text}`)); }
      catch (e) { return reply(sock, from, msg, `⚠️ ${e.message}`); }
    },
  },
  {
    name: 'traducir', aliases: ['translate'], description: 'Traduce texto con IA',
    async run({ sock, msg, from, text }) {
      if (!text) return reply(sock, from, msg, 'Uso: traducir idioma | texto');
      const [language, ...parts] = text.split('|');
      if (!parts.length) return reply(sock, from, msg, 'Uso: traducir inglés | Hola, ¿cómo estás?');
      try { return reply(sock, from, msg, await openAI(`Traduce al idioma ${language.trim()} el siguiente texto. Devuelve solo la traducción:\n${parts.join('|').trim()}`)); }
      catch (e) { return reply(sock, from, msg, `⚠️ ${e.message}`); }
    },
  },
  {
    name: 'explicar', aliases: ['explain'], description: 'Explica un tema con IA',
    async run({ sock, msg, from, text }) {
      if (!text) return reply(sock, from, msg, 'Indica qué tema quieres que explique.');
      try { return reply(sock, from, msg, await openAI(`Explica de manera sencilla y con un ejemplo: ${text}`)); }
      catch (e) { return reply(sock, from, msg, `⚠️ ${e.message}`); }
    },
  },
  {
    name: 'imaginar', aliases: ['imagenia'], description: 'Genera una imagen con IA', premiumOnly: true,
    async run({ sock, msg, from, text }) {
      if (!text) return reply(sock, from, msg, 'Describe la imagen que deseas crear.');
      const key = process.env.OPENAI_API_KEY;
      if (!key) return reply(sock, from, msg, 'Configura OPENAI_API_KEY para habilitar la generación de imágenes.');
      try {
        const r = await fetch('https://api.openai.com/v1/images/generations', { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ model: process.env.OPENAI_IMAGE_MODEL || 'gpt-image-1', prompt: clampText(text, 3000), size: '1024x1024' }), signal: AbortSignal.timeout(120000) });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error?.message || `HTTP ${r.status}`);
        const b64 = d.data?.[0]?.b64_json;
        if (!b64) throw new Error('La API no devolvió la imagen en formato esperado.');
        return sock.sendMessage(from, { image: Buffer.from(b64, 'base64'), caption: '🎨 Imagen generada por SPECTER-BOT.' }, { quoted: msg });
      } catch (e) { return reply(sock, from, msg, `⚠️ No se pudo generar la imagen: ${e.message}`); }
    },
  },
  {
    name: 'qr', aliases: ['qrcode'], description: 'Genera un código QR',
    async run({ sock, msg, from, text }) {
      if (!text) return reply(sock, from, msg, 'Escribe el texto o enlace que quieres convertir en QR.');
      try {
        const QRCode = require('qrcode');
        const buffer = await QRCode.toBuffer(text, { type: 'png', width: 800, margin: 2 });
        return sock.sendMessage(from, { image: buffer, caption: '📱 Código QR generado.' }, { quoted: msg });
      } catch (e) { return reply(sock, from, msg, `⚠️ Error generando QR: ${e.message}`); }
    },
  },
  {
    name: 'stickertexto', aliases: ['stext'], description: 'Crea un sticker con texto',
    async run({ sock, msg, from, text }) {
      if (!text) return reply(sock, from, msg, 'Escribe el texto del sticker.');
      try {
        const png = await makeTextImage(text, 'dark');
        const webp = await imageToWebp(png);
        const final = await addExif(webp, config.sticker.packname, config.sticker.author);
        return sock.sendMessage(from, { sticker: final }, { quoted: msg });
      } catch (e) { return reply(sock, from, msg, `⚠️ No se pudo crear el sticker: ${e.message}`); }
    },
  },
  {
    name: 'brat', aliases: ['brattexto'], description: 'Crea una imagen estilo Brat',
    async run({ sock, msg, from, text }) {
      if (!text) return reply(sock, from, msg, 'Escribe el texto para la imagen Brat.');
      try { return sock.sendMessage(from, { image: await makeTextImage(text, 'brat'), caption: '🟩 Brat creado.' }, { quoted: msg }); }
      catch (e) { return reply(sock, from, msg, `⚠️ ${e.message}`); }
    },
  },
  {
    name: 'logo3d', aliases: ['logotexto'], description: 'Crea un logo tipográfico',
    async run({ sock, msg, from, text }) {
      if (!text) return reply(sock, from, msg, 'Escribe el nombre para el logo.');
      try { return sock.sendMessage(from, { image: await makeTextImage(text, 'dark'), caption: '👑 Logo tipográfico generado. No es un render 3D real.' }, { quoted: msg }); }
      catch (e) { return reply(sock, from, msg, `⚠️ ${e.message}`); }
    },
  },
  {
    name: 'emojimix', aliases: ['mixemoji'], description: 'Crea una imagen combinando dos emojis',
    async run({ sock, msg, from, text }) {
      const emojis = String(text || '').trim().split(/\s+/).filter(Boolean);
      if (emojis.length < 2) return reply(sock, from, msg, 'Uso: .emojimix 😀 😎');
      try {
        const sharp = require('sharp');
        const svg = `<svg width="1024" height="1024" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" rx="140" fill="#182230"/><text x="512" y="590" font-size="350" text-anchor="middle">${emojis.slice(0, 2).join('')}</text></svg>`;
        const image = await sharp(Buffer.from(svg)).png().toBuffer();
        return sock.sendMessage(from, { image, caption: '🎭 Combinación de emojis.' }, { quoted: msg });
      } catch (e) { return reply(sock, from, msg, `⚠️ ${e.message}`); }
    },
  },
  {
    name: 'antifake', aliases: ['anti-fake'], description: 'Muestra el estado y limitaciones de validación de miembros', groupOnly: true, adminOnly: true,
    async run({ sock, msg, from }) {
      return reply(sock, from, msg, '🛡️ *CONTROL DE CUENTAS*\nWhatsApp no ofrece una señal fiable para determinar si una cuenta es falsa. SPECTER no expulsará miembros por usar LID, ocultar su número o no tener foto. Para moderación utiliza .welcome, .antilink, .antispam y .ban.');
    },
  },
  {
    name: 'pixel', aliases: ['pixelart'], description: 'Convierte una imagen citada a pixel art',
    async run({ sock, msg, from }) {
      try {
        const media = await getMedia(sock, msg);
        if (!media || !media.type.startsWith('image')) return reply(sock, from, msg, 'Envía o responde a una imagen con .pixel.');
        const sharp = require('sharp');
        const out = await sharp(media.buffer).resize(48, 48, { fit: 'inside', kernel: 'nearest' }).resize(768, 768, { fit: 'contain', kernel: 'nearest' }).png().toBuffer();
        return sock.sendMessage(from, { image: out, caption: '🧩 Pixel art creado.' }, { quoted: msg });
      } catch (e) { return reply(sock, from, msg, `⚠️ ${e.message}`); }
    },
  },
  {
    name: 'poll', aliases: ['encuesta'], description: 'Crea una encuesta de WhatsApp', groupOnly: true,
    async run({ sock, msg, from, text }) {
      const [question, ...opts] = String(text || '').split('|').map((x) => x.trim());
      const values = opts.filter(Boolean).slice(0, 12);
      if (!question || values.length < 2) return reply(sock, from, msg, 'Uso: .poll Pregunta | Opción 1 | Opción 2');
      return sock.sendMessage(from, { poll: { name: question, values, selectableCount: 1 } }, { quoted: msg });
    },
  },
  {
    name: 'admins', aliases: ['adminlist'], description: 'Muestra los administradores del grupo', groupOnly: true,
    async run({ sock, msg, from }) {
      const meta = await getMeta(sock, from, true);
      const admins = (meta.participants || []).filter((p) => p.admin);
      const mentions = unique(admins.flatMap((p) => [p.phoneNumber, p.jid, p.id, p.lid]).filter((v) => typeof v === 'string' && v.includes('@')));
      if (!admins.length) return reply(sock, from, msg, 'No se encontraron administradores.');
      return sock.sendMessage(from, { text: `🛡️ *ADMINISTRADORES DE ${meta.subject || 'GRUPO'}*\n\n${mentions.map((j, i) => `${i + 1}. @${j.split('@')[0]}`).join('\n')}`, mentions });
    },
  },
  {
    name: 'infogrupo', aliases: ['groupinfo'], description: 'Muestra información del grupo', groupOnly: true,
    async run({ sock, msg, from }) {
      const m = await getMeta(sock, from, true);
      const admins = (m.participants || []).filter((p) => p.admin).length;
      return reply(sock, from, msg, `👥 *INFORMACIÓN DEL GRUPO*\nNombre: ${m.subject || 'Sin nombre'}\nID: ${from}\nParticipantes: ${(m.participants || []).length}\nAdministradores: ${admins}\nCreado: ${m.creation ? new Date(m.creation * 1000).toLocaleString('es-PE') : 'No disponible'}\nDescripción: ${m.desc || 'Sin descripción'}`);
    },
  },
  {
    name: 'linkgrupo', aliases: ['grouplink'], description: 'Obtiene el enlace del grupo', groupOnly: true, adminOnly: true, botAdminOnly: true,
    async run({ sock, msg, from }) {
      const code = await sock.groupInviteCode(from);
      return reply(sock, from, msg, `🔗 https://chat.whatsapp.com/${code}`);
    },
  },
  {
    name: 'warnings', aliases: ['warns'], description: 'Consulta advertencias de un miembro', groupOnly: true, adminOnly: true,
    async run({ sock, msg, from, text }) {
      const target = await mentionTargets(sock, msg, text, from);
      if (!target) return reply(sock, from, msg, 'Menciona o escribe el número del miembro.');
      const count = getWarns(from, target.number);
      return sock.sendMessage(from, { text: `⚠️ @${target.number} tiene ${count} advertencia(s).`, mentions: [target.jid] }, { quoted: msg });
    },
  },
  {
    name: 'resetwarn', aliases: ['limpiarwarn'], description: 'Elimina advertencias de un miembro', groupOnly: true, adminOnly: true,
    async run({ sock, msg, from, text }) {
      const target = await mentionTargets(sock, msg, text, from);
      if (!target) return reply(sock, from, msg, 'Menciona o escribe el número del miembro.');
      clearWarns(from, target.number);
      return reply(sock, from, msg, `✅ Advertencias de ${target.number} reiniciadas.`);
    },
  },
  {
    name: 'mute', aliases: ['silenciarbot'], description: 'Impide que un miembro use comandos del bot en este grupo', groupOnly: true, adminOnly: true,
    async run({ sock, msg, from, text }) {
      const target = await mentionTargets(sock, msg, text, from);
      if (!target) return reply(sock, from, msg, 'Menciona o escribe el número del miembro.');
      const all = db.get('commandMutes', {}); all[`${from}:${target.number}`] = true; db.save('commandMutes');
      return reply(sock, from, msg, `🔇 ${target.number} ya no podrá usar comandos del bot en este grupo.`);
    },
  },
  {
    name: 'unmute', aliases: ['desilenciarbot'], description: 'Permite nuevamente usar comandos del bot', groupOnly: true, adminOnly: true,
    async run({ sock, msg, from, text }) {
      const target = await mentionTargets(sock, msg, text, from);
      if (!target) return reply(sock, from, msg, 'Menciona o escribe el número del miembro.');
      const all = db.get('commandMutes', {}); delete all[`${from}:${target.number}`]; db.save('commandMutes');
      return reply(sock, from, msg, `🔊 ${target.number} ya puede usar comandos del bot.`);
    },
  },
  {
    name: 'stats', aliases: ['estadisticas'], description: 'Muestra estadísticas del bot',
    async run({ sock, msg, from, isOwner }) {
      const usage = db.get('commandStats', {});
      const total = Object.values(usage).reduce((a, b) => a + Number(b || 0), 0);
      const users = db.get('users', { premium: [], registered: {} });
      const registered = Array.isArray(users.registered) ? users.registered.length : Object.keys(users.registered || {}).length;
      return reply(sock, from, msg, `📊 *ESTADÍSTICAS SPECTER*\nTiempo activo: ${runtime(process.uptime())}\nComandos ejecutados: ${total}\nUsuarios registrados: ${registered}\nUsuarios Premium: ${(users.premium || []).length}\nNode.js: ${process.version}\nMemoria RSS: ${(process.memoryUsage().rss / 1024 / 1024).toFixed(1)} MB`);
    },
  },
  {
    name: 'backup', aliases: ['respaldo'], description: 'Envía un respaldo JSON al Owner', ownerOnly: true, mainOnly: true,
    async run({ sock, msg, from, isGroup }) {
      if (isGroup) return reply(sock, from, msg, 'Por seguridad, ejecuta .backup en el chat privado del bot.');
      const snapshot = {
        generatedAt: new Date().toISOString(),
        users: db.get('users', { premium: [], registered: {} }),
        owners: db.get('owners', []), groups: db.get('groups', {}),
        warnings: db.get('warnings', {}), aiSettings: db.get('aiSettings', {}),
        groupActivity: db.get('groupActivity', {}), commandMutes: db.get('commandMutes', {}),
        commandStats: db.get('commandStats', {}),
      };
      const buffer = Buffer.from(JSON.stringify(snapshot, null, 2));
      return sock.sendMessage(from, { document: buffer, mimetype: 'application/json', fileName: `specter-backup-${Date.now()}.json`, caption: '🗄️ Respaldo de datos de SPECTER-BOT.' }, { quoted: msg });
    },
  },
  {
    name: 'restart', aliases: ['reiniciar'], description: 'Reinicia el proceso del bot', ownerOnly: true, mainOnly: true,
    async run({ sock, msg, from }) {
      await reply(sock, from, msg, '♻️ Reinicio solicitado. El servicio volverá a iniciar automáticamente si tu hosting tiene autorestart.');
      setTimeout(() => process.exit(0), 1200).unref();
    },
  },
  {
    name: 'setname', aliases: ['nombrebot'], description: 'Cambia el nombre visible del bot', ownerOnly: true,
    async run({ sock, msg, from, text }) {
      if (!text) return reply(sock, from, msg, `Nombre actual: ${config.botName}\nUso: .setname SPECTER-BOT`);
      const settings = db.get('runtimeSettings', {}); settings.botName = clampText(text, 40); db.save('runtimeSettings'); config.botName = settings.botName;
      return reply(sock, from, msg, `✅ Nombre actualizado: ${config.botName}`);
    },
  },
  {
    name: 'setprefix', aliases: ['prefijos'], description: 'Añade o elimina prefijos sin borrar los demás', ownerOnly: true,
    async run({ sock, msg, from, args }) {
      const action = String(args[0] || 'list').toLowerCase(); const value = String(args[1] || '').trim();
      const settings = db.get('runtimeSettings', {}); const list = Array.isArray(settings.prefix) ? settings.prefix : [...config.prefix];
      if (action === 'list') return reply(sock, from, msg, `Prefijos actuales: ${list.join(' ')}`);
      if (!value || value.length > 3) return reply(sock, from, msg, 'Uso: .setprefix add !  |  .setprefix del !  |  .setprefix list');
      if (action === 'add' && !list.includes(value)) list.push(value);
      else if (action === 'del') {
        if (list.length <= 1) return reply(sock, from, msg, 'Debe quedar al menos un prefijo.');
        const i = list.indexOf(value); if (i >= 0) list.splice(i, 1);
      } else if (!['add', 'del'].includes(action)) return reply(sock, from, msg, 'Acción válida: add, del o list.');
      settings.prefix = list; db.save('runtimeSettings'); config.prefix = list;
      return reply(sock, from, msg, `✅ Prefijos actualizados: ${list.join(' ')}`);
    },
  },
  {
    name: 'broadcast', aliases: ['anuncio'], description: 'Publica un anuncio en el canal configurado', ownerOnly: true, mainOnly: true,
    async run({ sock, msg, from, text, isGroup }) {
      if (isGroup) return reply(sock, from, msg, 'Ejecuta este comando en privado.');
      if (!config.channelJid) return reply(sock, from, msg, 'Configura CHANNEL_JID con el ID del canal autorizado.');
      if (!text) return reply(sock, from, msg, 'Escribe el anuncio.');
      await sock.sendMessage(config.channelJid, { text: `📢 *${config.botName}*\n\n${clampText(text, 3000)}` });
      return reply(sock, from, msg, '✅ Anuncio publicado en el canal configurado.');
    },
  },
  {
    name: 'gitclone', aliases: ['githubzip'], description: 'Descarga un repositorio público de GitHub', premiumOnly: true,
    async run({ sock, msg, from, text }) {
      const match = String(text || '').match(/^(?:https?:\/\/)?github\.com\/([\w.-]+)\/([\w.-]+)(?:\/tree\/([\w./-]+))?\/?$/i);
      if (!match) return reply(sock, from, msg, 'Uso: .gitclone https://github.com/usuario/repositorio');
      const owner = match[1], repo = match[2].replace(/\.git$/, '');
      let branch = match[3] || '';
      if (!branch) {
        const meta = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
          headers: { 'User-Agent': 'SPECTER-BOT' }, signal: AbortSignal.timeout(15000),
        });
        if (!meta.ok) return reply(sock, from, msg, `GitHub no pudo localizar el repositorio (HTTP ${meta.status}).`);
        const info = await meta.json();
        branch = info.default_branch || 'main';
      }
      const url = `https://codeload.github.com/${owner}/${repo}/zip/${encodeURIComponent(branch)}`;
      const r = await fetch(url, { signal: AbortSignal.timeout(60000) });
      if (!r.ok) return reply(sock, from, msg, `No se pudo descargar el repositorio (HTTP ${r.status}).`);
      const buffer = Buffer.from(await r.arrayBuffer());
      if (buffer.length > 45 * 1024 * 1024) return reply(sock, from, msg, 'El repositorio supera el límite de 45 MB.');
      return sock.sendMessage(from, { document: buffer, mimetype: 'application/zip', fileName: `${repo}.zip`, caption: `📦 Repositorio público ${owner}/${repo}` }, { quoted: msg });
    },
  },
  {
    name: 'spotify', aliases: ['spinfo'], description: 'Obtiene información pública de un enlace de Spotify',
    async run({ sock, msg, from, text }) {
      if (!/^https?:\/\/(open\.)?spotify\.com\//i.test(String(text || ''))) return reply(sock, from, msg, 'Envía un enlace público de Spotify.');
      try {
        const r = await fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(text)}`, { signal: AbortSignal.timeout(15000) });
        const d = await r.json(); if (!r.ok) throw new Error('Spotify no pudo leer ese enlace.');
        return reply(sock, from, msg, `🎵 *${d.title || 'Spotify'}*\nAutor: ${d.author_name || 'No disponible'}\nEnlace: ${text}`);
      } catch (e) { return reply(sock, from, msg, `⚠️ ${e.message}`); }
    },
  },
  ...['play', 'pinterest', 'facebook', 'instagram', 'apk'].map((name) => ({
    name,
    aliases: name === 'play' ? ['musica'] : [],
    description: name === 'play' ? 'Busca audio con el proveedor configurado' : `Consulta ${name} mediante el proveedor multimedia configurado`,
    async run({ sock, msg, from, text }) {
      if (!text) return reply(sock, from, msg, `Indica una búsqueda o enlace para .${name}.`);
      try {
        const d = await callMediaProvider(name, text);
        if (d.base64) {
          const buffer = Buffer.from(d.base64, 'base64');
          if (buffer.length > 45 * 1024 * 1024) throw new Error('El archivo supera 45 MB.');
          const isAudio = String(d.mimeType || '').startsWith('audio/');
          return sock.sendMessage(from, isAudio ? { audio: buffer, mimetype: d.mimeType || 'audio/mpeg', fileName: d.fileName || `${name}.mp3` } : { document: buffer, mimetype: d.mimeType || 'application/octet-stream', fileName: d.fileName || `${name}.bin` }, { quoted: msg });
        }
        return reply(sock, from, msg, `✅ ${d.title || 'Resultado'}\n${d.url}`);
      } catch (e) { return reply(sock, from, msg, `⚠️ ${e.message}`); }
    },
  })),
];

module.exports = commands;
