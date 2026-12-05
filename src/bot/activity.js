const { normalizeMessageContent } = require('@whiskeysockets/baileys');
const db = require('../database/db');
const { jidToNumber } = require('../utils/helpers');
const { getRawSender, getSenderJid } = require('../utils/message');

const IGNORED = ['protocolMessage', 'senderKeyDistributionMessage', 'messageContextInfo', 'reactionMessage'];

let timer = null;

function store() {
  return db.get('activity', {});
}

// Guarda cada 60 s como máximo (en un grupo activo habría una escritura por mensaje)
function scheduleSave() {
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    db.save('activity');
  }, 60 * 1000);
}

// Momento desde el que el bot lleva el registro
function sinceTs() {
  const m = db.get('activityMeta', {});
  if (!m.since) {
    m.since = Date.now();
    db.save('activityMeta');
  }
  return m.since;
}

function markActivity(groupJid, ids, ts = Date.now()) {
  sinceTs();
  const s = store();
  const g = s[groupJid] || (s[groupJid] = { users: {} });
  for (const id of ids) {
    const n = jidToNumber(id);
    if (n && (!g.users[n] || ts > g.users[n])) g.users[n] = ts;
  }
  scheduleSave();
}

function trackActivity(sock, msg) {
  if (!msg || !msg.message || !msg.key || msg.key.fromMe) return;
  const from = msg.key.remoteJid;
  if (!from || !from.endsWith('@g.us')) return;

  const content = normalizeMessageContent(msg.message);
  if (!content) return;
  if (Object.keys(content).every((k) => IGNORED.includes(k))) return;

  const ts = Number(msg.messageTimestamp) * 1000 || Date.now();
  markActivity(from, [getRawSender(sock, msg), getSenderJid(sock, msg)], ts);
}

function groupUsers(groupJid) {
  const g = store()[groupJid];
  return (g && g.users) || {};
}

module.exports = { trackActivity, markActivity, groupUsers, sinceTs };
