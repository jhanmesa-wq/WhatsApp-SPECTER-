const { normalizeMessageContent } = require('@whiskeysockets/baileys');
const config = require('../config');
const db = require('../database/db');
const { extractText, collectText, getSenderJid, getRawSender, ensureSenderKnown } = require('../utils/message');
const { getGroup, isOwnerNumber, jidToNumber } = require('../utils/helpers');
const { getMeta, isAdminOf, isBotAdmin, invalidate } = require('../utils/groups');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = (min, max) => Math.floor(min + Math.random() * (max - min + 1));

const LINK_INVITE = /chat\.whatsapp\.com\/[0-9A-Za-z]{18,}/i;
const LINK_ANY = /(https?:\/\/|www\.)\S+/i;

const spamState = new Map(); // "grupo:numero" -> { sig, count, first }
const locks = new Set();     // grupos cerrados por antispam
const noAdminWarned = new Map();

function currentSock(fallback) {
  try {
    const s = require('./connection').getSocket();
    return s || fallback;
  } catch {
    return fallback;
  }
}

// Firma del mensaje: texto o huella del archivo (sticker, imagen, etc.)
function signature(msg) {
  const content = normalizeMessageContent(msg.message);
  if (!content) return null;

  const text = extractText(msg.message).trim();
  if (text) return 't:' + text.toLowerCase();

  for (const type of ['stickerMessage', 'imageMessage', 'videoMessage', 'audioMessage', 'documentMessage']) {
    if (content[type]) {
      const sha = content[type].fileSha256;
      return `${type}:${sha ? Buffer.from(sha).toString('base64') : 'x'}`;
    }
  }
  return null;
}

// ---------- Reabrir el grupo (persistente: sobrevive a reinicios) ----------
function reopenStore() {
  return db.get('reopen', {});
}

async function reopenGroup(sock, from) {
  const store = reopenStore();
  for (let i = 0; i < 3; i++) {
    try {
      await sock.groupSettingUpdate(from, 'not_announcement');
      delete store[from];
      db.save('reopen');
      locks.delete(from);
      invalidate(from);
      await sock
        .sendMessage(from, { text: '🔓 El grupo se abrió de nuevo. Por favor, evita repetir mensajes.' })
        .catch(() => {});
      return;
    } catch (err) {
      console.error(`[ANTISPAM] No pude reabrir ${from} (intento ${i + 1}):`, err.message);
      await sleep(3000);
      sock = currentSock(sock);
    }
  }
  locks.delete(from);
}

function scheduleReopen(sock, from, ms) {
  locks.add(from);
  setTimeout(() => reopenGroup(currentSock(sock), from), ms);
}

// Se llama al conectar: reabre los grupos que quedaron cerrados si el bot se reinició
async function resumePending(sock) {
  const store = reopenStore();
  const now = Date.now();
  for (const [jid, at] of Object.entries(store)) {
    if (locks.has(jid)) continue;
    scheduleReopen(sock, jid, Math.max(1000, at - now));
  }
}
// ----- Antilink (los admins nunca se tocan) -----
async function handleModeration(sock, msg, from, rawSender, settings, senderIsAdmin, botAdmin) {
  if (settings.antilink && !senderIsAdmin && botAdmin) {
    const text = collectText(msg.message);
    const re = config.moderation.antilinkMode === 'all' ? LINK_ANY : LINK_INVITE;
    // En modo "invitaciones" también se revisa el texto sin espacios (para "chat . whatsapp . com/…")
    const hit =
      text && (re.test(text) || (config.moderation.antilinkMode !== 'all' && re.test(text.replace(/\s+/g, ''))));
    if (hit) {
      await antilinkAction(sock, msg, from, rawSender);
      return true;
    }
  }
  return false;
}

// ---------- Antilink ----------
async function antilinkAction(sock, msg, from, rawSender) {
  try {
    await sock.sendMessage(from, { delete: msg.key });
  } catch (err) {
    console.error('[ANTILINK] No pude borrar el mensaje:', err.message);
  }

  await sleep(rand(800, 1600));
  const kick = config.moderation.antilinkKick;

  await sock
    .sendMessage(from, {
      text: `🚫 *ANTILINK*\n\n@${jidToNumber(rawSender)}, aquí no se permiten links.${kick ? '\nSerás expulsado/a.' : ''}`,
      mentions: [rawSender],
    })
    .catch(() => {});

  if (kick) {
    await sleep(rand(1000, 2000));
    try {
      await sock.groupParticipantsUpdate(from, [rawSender], 'remove');
    } catch (err) {
      console.error('[ANTILINK] No pude expulsar:', err.message);
    }
  }
}

// ---------- Antispam ----------
async function triggerSpam(sock, meta, from, rawSender, botAdmin) {
  const cfg = config.moderation.antispam;

  if (!botAdmin) {
    const last = noAdminWarned.get(from) || 0;
    if (Date.now() - last > 60000) {
      noAdminWarned.set(from, Date.now());
      await sock
        .sendMessage(from, { text: '⚠️ Detecté spam, pero necesito ser *admin* para cerrar el grupo.' })
        .catch(() => {});
    }
    return;
  }

  if (meta.announce) return; // ya estaba cerrado por un admin: no lo reabrimos nosotros

  locks.add(from);
  try {
    await sock.groupSettingUpdate(from, 'announcement');
  } catch (err) {
    locks.delete(from);
    console.error('[ANTISPAM] No pude cerrar el grupo:', err.message);
    return;
  }

  invalidate(from);
  const store = reopenStore();
  store[from] = Date.now() + cfg.closeMs;
  db.save('reopen');

  const secs = Math.round(cfg.closeMs / 1000);
  await sock
    .sendMessage(from, {
      text: `🚨 *ANTISPAM*\n\n@${jidToNumber(rawSender)} envió más de ${cfg.maxRepeats} mensajes repetidos.\n🔒 Cierro el grupo ${secs} segundos.`,
      mentions: [rawSender],
    })
    .catch(() => {});

  setTimeout(() => reopenGroup(currentSock(sock), from), cfg.closeMs);
}

// ---------- Punto de entrada: se llama con cada mensaje ----------
async function moderate(sock, msg) {
  if (!msg || !msg.message || !msg.key || msg.key.fromMe) return;

  const from = msg.key.remoteJid;
  if (!from || !from.endsWith('@g.us')) return;

  const settings = getGroup(from);
  if (!settings.antilink && !settings.antispam) return;

  // Ignora mensajes viejos (historial al reconectar)
  const ts = Number(msg.messageTimestamp) || 0;
  if (ts && Math.floor(Date.now() / 1000) - ts > 30) return;
  await ensureSenderKnown(sock, msg);
  const senderJid = getSenderJid(sock, msg);
  const rawSender = getRawSender(sock, msg);
  const senderNumber = jidToNumber(senderJid);

  if (isOwnerNumber(senderNumber)) return;

  let meta;
  try {
    meta = await getMeta(sock, from);
  } catch {
    return;
  }

  const senderIsAdmin = isAdminOf(meta, [rawSender, senderJid]);
  const botAdmin = isBotAdmin(meta, sock);

  // ----- Antilink (los admins nunca se tocan) -----
  if (settings.antilink && !senderIsAdmin && botAdmin) {
    const text = extractText(msg.message);
    const re = config.moderation.antilinkMode === 'all' ? LINK_ANY : LINK_INVITE;
    if (text && re.test(text)) {
      await antilinkAction(sock, msg, from, rawSender);
      return;
    }
  }

  // ----- Antispam -----
  if (settings.antispam) {
    const cfg = config.moderation.antispam;
    if (cfg.ignoreAdmins && senderIsAdmin) return;
    if (locks.has(from)) return;

    const sig = signature(msg);
    if (!sig) return;

    const key = `${from}:${senderNumber}`;
    const now = Date.now();
    let st = spamState.get(key);

    if (!st || st.sig !== sig || now - st.first > cfg.windowMs) {
      st = { sig, count: 0, first: now };
    }
    st.count += 1;
    spamState.set(key, st);

    // Limpieza para que el mapa no crezca sin fin
    if (spamState.size > 2000) {
      for (const [k, v] of spamState) if (now - v.first > cfg.windowMs) spamState.delete(k);
    }

    if (st.count > cfg.maxRepeats) {
      spamState.delete(key);
      await triggerSpam(sock, meta, from, rawSender, botAdmin);
    }
  }
}

module.exports = { moderate, resumePending };
