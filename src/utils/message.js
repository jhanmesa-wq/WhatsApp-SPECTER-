const { normalizeMessageContent } = require('@whiskeysockets/baileys');
const { jidToNumber } = require('./helpers');
const { getMeta } = require('./groups');
const { proto, generateWAMessageFromContent } = require('@whiskeysockets/baileys');
const { runtime } = require('../../utils/helpers');
const { reactWithSticker } = require('../../utils/stickerReact');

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

function extractText(message) {
  if (!message) return '';
  const m = normalizeMessageContent(message);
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
// Identificador "crudo" de quien envía (el que usa WhatsApp, puede ser un LID)
function getRawSender(sock, msg) {
  const k = msg.key;
  const from = k.remoteJid;
  if (k.fromMe) return sock.user.id;
  if (from.endsWith('@g.us')) return k.participant || msg.participant;
  return from;
}

// Quien envía, preferiendo el número de teléfono real cuando WhatsApp lo da (versiones nuevas con LID)
function getSenderJid(sock, msg) {
  const k = msg.key;
  const from = k.remoteJid;
  if (k.fromMe) return sock.user.id;

  if (from.endsWith('@g.us')) {
    const alt = k.participantAlt;
    return alt && alt.endsWith('@s.whatsapp.net') ? alt : k.participant || msg.participant;
  }

  const alt = k.remoteJidAlt;
  return from.endsWith('@lid') && alt ? alt : from;
}

function getContext(message) {
  const content = normalizeMessageContent(message);
  if (!content) return null;
  for (const value of Object.values(content)) {
    if (value && typeof value === 'object' && value.contextInfo) return value.contextInfo;
  }
  return null;
}

// Intenta convertir un JID (normal o LID) en un número de teléfono real
async function jidToRealNumber(sock, groupJid, jid) {
  if (!jid) return null;
  if (jid.endsWith('@s.whatsapp.net')) return jidToNumber(jid);

  if (jid.endsWith('@lid')) {
    if (groupJid && groupJid.endsWith('@g.us')) {
      try {
        const meta = await getMeta(sock, groupJid);
        const p = (meta.participants || []).find((x) => x.id === jid || x.lid === jid);
        const pn = p && (p.phoneNumber || p.jid);
        if (pn && pn.endsWith('@s.whatsapp.net')) return jidToNumber(pn);
      } catch {}
    }
    try {
      const repo = sock.signalRepository && sock.signalRepository.lidMapping;
      if (repo && repo.getPNForLID) {
        const pn = await repo.getPNForLID(jid);
        if (pn) return jidToNumber(pn);
      }
    } catch {}
  }
  return null;
}

// Obtiene el número objetivo: mención > mensaje respondido > número escrito
async function resolveTarget(sock, msg, text, groupJid) {
  const ctx = getContext(msg.message);
  const jids = [];
  if (ctx && Array.isArray(ctx.mentionedJid)) jids.push(...ctx.mentionedJid);
  if (ctx && ctx.participant) jids.push(ctx.participant);

  if (jids.length) {
    for (const jid of jids) {
      const n = await jidToRealNumber(sock, groupJid, jid);
      if (n) return n;
    }
    return null; // había mención pero no se pudo obtener el número real
  }

  const digits = String(text || '').replace(/\D/g, '');
  if (digits.length >= 8 && digits.length <= 15) return digits;
  return null;
}

module.exports = {
  extractText,
  getRawSender,
  getSenderJid,
  getContext,
  jidToRealNumber,
  resolveTarget,
};
