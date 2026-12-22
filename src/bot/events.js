const config = require('../config');
const { antiKudeta } = require('./antikudeta');
const { isQuiet } = require('../utils/quiet');
const { getGroup, jidToNumber } = require('../utils/helpers');
const { getMeta, invalidate } = require('../utils/groups');
const { enforceOnJoin } = require('./bans');
const { markActivity } = require('./activity');


const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = (min, max) => Math.floor(min + Math.random() * (max - min + 1));

function fill(template, vars) {
  return template.replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? vars[k] : ''));
}

// Descarga la foto de perfil (si es privada, usa la del grupo) y la convierte a PNG o WebP
async function getAvatar(sock, jid, groupJid) {
  let buffer = null;

  for (const target of [jid, groupJid]) {
    try {
      const url = await sock.profilePictureUrl(target, 'image');
      if (!url) continue;
      const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
      if (!res.ok) continue;
      buffer = Buffer.from(await res.arrayBuffer());
      if (buffer.length) break;
    } catch {
      // sin foto o privada: se prueba con la siguiente
    }
  }

  if (!buffer || !buffer.length) return null;

  try {
    const sharp = require('sharp');
    const asWebp = config.welcome.imageFormat === 'webp';
    let pipeline = sharp(buffer).resize(640, 640, { fit: 'cover' });
    pipeline = asWebp ? pipeline.webp({ quality: 90 }) : pipeline.png();
    return {
      buffer: await pipeline.toBuffer(),
      mimetype: asWebp ? 'image/webp' : 'image/png',
    };
  } catch (err) {
    console.error('[WELCOME] No pude convertir la imagen:', err.message);
    return { buffer, mimetype: 'image/jpeg' };
  }
}

async function handleParticipants(sock, update) {
  const groupJid = update.id;
  const action = update.action;

  invalidate(groupJid);
  antiKudeta(sock, update).catch((e) => console.error('Error en anti-kudeta:', e.message));
  if (action !== 'add' && action !== 'remove') return;
  // Si entra alguien baneado, se vuelve a expulsar (aunque la bienvenida esté apagada)
  let kicked = [];
  if (action === 'add') {
    kicked = await enforceOnJoin(sock, groupJid, update.participants).catch((e) => {
      console.error('Error aplicando bans:', e.message);
      return [];
    });
      }
    // Quien entra recibe 10 días de gracia antes de contar como "fantasma"
  if (action === 'add') {
    const joined = (update.participants || []).map((p) => (typeof p === 'string' ? p : p.id || p.jid)).filter(Boolean);
    markActivity(groupJid, joined);
  }
  const settings = getGroup(groupJid);
  if (isQuiet(groupJid)) return;
  if (!settings.welcome) return;

  // Versiones nuevas mandan objetos; las viejas, texto
  const jids = (update.participants || [])
    .map((p) => (typeof p === 'string' ? p : p.id || p.jid))
    .filter(Boolean);

  // Ignora los eventos del propio bot
  const botNumbers = [sock.user && sock.user.id, sock.user && sock.user.lid].filter(Boolean).map(jidToNumber);
  const targets = jids.filter((j) => !botNumbers.includes(jidToNumber(j)) && !kicked.includes(j))
    .slice(0, config.welcome.maxPerEvent);
  if (!targets.length) return;


  let meta;
  try {
    meta = await getMeta(sock, groupJid, true);
  } catch {
    return;
  }

  const groupName = meta.subject || 'el grupo';
  const count = (meta.participants || []).length;
  const template = action === 'add' ? config.welcome.welcomeText : config.welcome.byeText;

  for (const jid of targets) {
      // Solo pausa entre mensajes cuando entran varios a la vez
    if (jid !== targets[0]) await sleep(rand(1500, 3500));

    const text = fill(template, {
      user: `@${jidToNumber(jid)}`,
      group: groupName,
      count: String(count),
    });

    const avatar = await getAvatar(sock, jid, groupJid);

    try {
      if (avatar) {
        await sock.sendMessage(groupJid, {
          image: avatar.buffer,
          mimetype: avatar.mimetype,
          caption: text,
          mentions: [jid],
        });
      } else {
        await sock.sendMessage(groupJid, { text, mentions: [jid] });
      }
    } catch (err) {
      console.error('[WELCOME] No pude enviar con imagen, mando solo texto:', err.message);
      await sock.sendMessage(groupJid, { text, mentions: [jid] }).catch(() => {});
    }
  }
}

module.exports = { handleParticipants };
