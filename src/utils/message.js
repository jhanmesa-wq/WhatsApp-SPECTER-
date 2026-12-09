const { normalizeMessageContent } = require('@whiskeysockets/baileys');
const { jidToNumber, learnLid, resolveLid } = require('./helpers');
const { getMeta, findParticipant } = require('./groups');
const { proto, generateWAMessageFromContent } = require('@whiskeysockets/baileys');
const { runtime } = require('./helpers');
const { reactWithSticker } = require('./stickerReact');

// Respuesta de un botón/lista interactiva: viene como JSON con el id que mandamos
function nativeFlowId(m) {
  try {
    const flow = m.interactiveResponseMessage && m.interactiveResponseMessage.nativeFlowResponseMessage;
    if (!flow || !flow.paramsJson) return '';
    const parsed = JSON.parse(flow.paramsJson);
    return (parsed && parsed.id) || '';
  } catch {
    return '';
  }
}
// Los estados de grupo llegan envueltos: se desenvuelven para leer su texto
function unwrapGroupStatus(message) {
  let m = message;
  for (let i = 0; i < 3 && m; i++) {
    const inner =
      (m.groupStatusMessageV2 && m.groupStatusMessageV2.message) ||
      (m.groupStatusMessage && m.groupStatusMessage.message);
    if (!inner) break;
    m = inner;
  }
  return m;
}

function extractText(message) {
  if (!message) return '';
  const m = normalizeMessageContent(unwrapGroupStatus(message));
  if (!m) return '';
  return (
    m.conversation ||
    (m.extendedTextMessage && m.extendedTextMessage.text) ||
    (m.imageMessage && m.imageMessage.caption) ||
    (m.videoMessage && m.videoMessage.caption) ||
    (m.documentMessage && m.documentMessage.caption) ||
    (m.buttonsResponseMessage && m.buttonsResponseMessage.selectedButtonId) ||
    (m.listResponseMessage &&
      m.listResponseMessage.singleSelectReply &&
      m.listResponseMessage.singleSelectReply.selectedRowId) ||
    (m.templateButtonReplyMessage && m.templateButtonReplyMessage.selectedId) ||
    nativeFlowId(m) ||
    ''
  );
}

// Todo el texto donde puede esconderse un link: mensaje, pie de foto, vista previa, nombre de archivo
function collectText(message) {
  if (!message) return '';
  const m = normalizeMessageContent(unwrapGroupStatus(message));
  if (!m) return '';

  const parts = [extractText(message)];
  const ext = m.extendedTextMessage;
  if (ext) parts.push(ext.matchedText, ext.canonicalUrl, ext.title, ext.description);
  for (const t of ['imageMessage', 'videoMessage', 'documentMessage']) {
    if (m[t]) parts.push(m[t].caption, m[t].fileName);
  }
  return parts.filter(Boolean).join('\n');
}

// Identificador "crudo" de quien envía (el que usa WhatsApp, puede ser un LID)
function getRawSender(sock, msg) {
  const k = msg.key;
  const from = k.remoteJid;
  if (k.fromMe) return sock.user.id;
  if (from.endsWith('@g.us')) return k.participant || msg.participant;
  return from;
}

// Número real que WhatsApp entrega junto al LID (el nombre del campo cambia según la versión)
function altPn(k) {
  for (const v of [k.participantAlt, k.remoteJidAlt, k.participantPn, k.participant_pn]) {
    if (v && String(v).endsWith('@s.whatsapp.net')) return v;
  }
  return null;
}

// Quien envía, con su número real (usando lo aprendido si viene como LID)
function getSenderJid(sock, msg) {
  const k = msg.key;
  const from = k.remoteJid;
  if (k.fromMe) return sock.user.id;

  const raw = from.endsWith('@g.us') ? k.participant || msg.participant : from;

  const alt = altPn(k);
  if (alt) {
    if (raw && raw.endsWith('@lid')) learnLid(raw, alt);
    return alt;
  }

  if (raw && raw.endsWith('@lid')) {
    const pn = resolveLid(raw);
    if (pn) return `${pn}@s.whatsapp.net`;
  }
  return raw;
}

// Se llama antes de leer el remitente: si viene como LID desconocido, intenta averiguar su número
const triedAt = new Map();

async function ensureSenderKnown(sock, msg) {
  try {
    const k = msg.key;
    if (!k || k.fromMe) return;

    const from = k.remoteJid;
    const raw = from.endsWith('@g.us') ? k.participant || msg.participant : from;
    if (!raw || !raw.endsWith('@lid')) return;

    const alt = altPn(k);
    if (alt) return learnLid(raw, alt);
    if (resolveLid(raw)) return;

    // 1) Datos del grupo (en caché)
    if (from.endsWith('@g.us')) {
      await getMeta(sock, from);
      if (resolveLid(raw)) return;
    }

    // 2) Un intento extra cada 10 minutos por persona, para no pedir datos de más
    const last = triedAt.get(raw) || 0;
    if (Date.now() - last < 10 * 60 * 1000) return;
    triedAt.set(raw, Date.now());
    if (triedAt.size > 500) {
      for (const [r, t] of triedAt) if (Date.now() - t > 10 * 60 * 1000) triedAt.delete(r);
    }

    if (from.endsWith('@g.us')) {
      await getMeta(sock, from, true);
      if (resolveLid(raw)) return;
    }

    // 3) El mapa interno de la librería (si lo tiene)
    const repo = sock.signalRepository && sock.signalRepository.lidMapping;
    if (repo && repo.getPNForLID) {
      const pn = await repo.getPNForLID(raw);
      if (pn) learnLid(raw, pn);
    }
  } catch {
    // si no se puede averiguar, se sigue con lo que haya
  }
}

function getContext(message) {
  const content = normalizeMessageContent(message);
  if (!content) return null;
  for (const value of Object.values(content)) {
    if (value && typeof value === 'object' && value.contextInfo) return value.contextInfo;
  }
  return null;
}
const forcedAt = new Map(); // grupo -> última actualización forzada

// Intenta averiguar el número real de un JID (normal o LID). Devuelve null si no se puede.
async function jidToRealNumber(sock, groupJid, jid) {
  if (!jid) return null;
  if (jid.endsWith('@s.whatsapp.net')) return jidToNumber(jid);
  if (!jid.endsWith('@lid')) return jidToNumber(jid) || null;

  // 1) Ya lo aprendimos antes
  const known = resolveLid(jid);
  if (known) return known;

  // 2) Datos del grupo (primero en caché; si no sale, una actualización forzada cada 5 minutos)
  if (groupJid && groupJid.endsWith('@g.us')) {
    for (const force of [false, true]) {
      if (force) {
        if (Date.now() - (forcedAt.get(groupJid) || 0) < 5 * 60 * 1000) break;
        forcedAt.set(groupJid, Date.now());
      }
      try {
        const meta = await getMeta(sock, groupJid, force); // getMeta aprende los números de los participantes
        const again = resolveLid(jid);
        if (again) return again;

        const p = (meta.participants || []).find((x) => x.id === jid || x.lid === jid);
        const pn = p && [p.phoneNumber, p.jid].find((v) => v && String(v).endsWith('@s.whatsapp.net'));
        if (pn) {
          learnLid(jid, pn);
          return jidToNumber(pn);
        }
      } catch {
        // si falla, se prueba con lo siguiente
      }
    }
  }

  // 3) La tabla interna de la librería (si la tiene)
  try {
    const repo = sock.signalRepository && sock.signalRepository.lidMapping;
    if (repo && repo.getPNForLID) {
      for (const v of [jid, jidToNumber(jid)]) {
        const pn = await repo.getPNForLID(v);
        if (pn) {
          learnLid(jid, pn);
          return jidToNumber(pn);
        }
      }
    }
  } catch {
    // sin tabla interna
  }

  return null;
}

// Detecta a quién se refiere el comando: mención > mensaje respondido > número escrito.
// Devuelve { number, jid, resolved }:
//  - number:   número real si se pudo averiguar; si no, el ID oculto (sirve igual para identificar a la persona)
//  - jid:      el identificador que el grupo reconoce (para menciones y acciones)
//  - resolved: true si "number" es un número de teléfono real
async function resolveTargetFull(sock, msg, text, groupJid) {
  const ctx = getContext(msg.message);
  const isGroup = Boolean(groupJid && groupJid.endsWith('@g.us'));

  const candidates = [];
  if (ctx && Array.isArray(ctx.mentionedJid)) candidates.push(...ctx.mentionedJid);
  if (ctx && ctx.participant) candidates.push(ctx.participant);

  // Sin mención ni respuesta: número escrito
  if (!candidates.length) {
    const digits = String(text || '').replace(/\D/g, '');
    if (digits.length < 8 || digits.length > 15) return null;

    let jid = `${digits}@s.whatsapp.net`;
    if (isGroup) {
      try {
        const meta = await getMeta(sock, groupJid);
        const p = findParticipant(meta, digits);
        if (p) jid = p.id;
      } catch {}
    }
    return { number: digits, jid, resolved: true };
  }

  // Se ignora al propio bot, salvo que sea la única opción
  const botNums = [sock.user && sock.user.id, sock.user && sock.user.lid].filter(Boolean).map(jidToNumber);
  const raw = candidates.find((j) => j && !botNums.includes(jidToNumber(j))) || candidates[0];

  const real = await jidToRealNumber(sock, groupJid, raw);
  const number = real || jidToNumber(raw);
  if (!number) return null;

  let jid = raw;
  if (isGroup) {
    try {
      const meta = await getMeta(sock, groupJid);
      const p =
        findParticipant(meta, number) ||
        (meta.participants || []).find((x) => x.id === raw || x.lid === raw);
      if (p) jid = p.id;
    } catch {}
  }

  return { number, jid, resolved: Boolean(real) };
}

// Versión corta: solo el número
async function resolveTarget(sock, msg, text, groupJid) {
  const full = await resolveTargetFull(sock, msg, text, groupJid);
  return full ? full.number : null;
}
 

  const digits = String(text || '').replace(/\D/g, '');
  if (digits.length >= 8 && digits.length <= 15) return digits;
  return null;
}
module.exports = {
  extractText,
  collectText,
  unwrapGroupStatus,
  getRawSender,
  getSenderJid,
  ensureSenderKnown,
  getContext,
  jidToRealNumber,
  resolveTarget,
  resolveTargetFull,
};
