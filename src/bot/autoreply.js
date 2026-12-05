const config = require('../config');
const db = require('../database/db');
const { getGroup, getUser, isOwnerNumber, jidToNumber } = require('../utils/helpers');
const { extractText, getSenderJid, ensureSenderKnown, getContext } = require('../utils/message');
const { fetchBuffer } = require('../utils/safeFetch');
const { toVoiceNote } = require('../utils/audio');
const { answer, withinDaily } = require('./ai');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = (min, max) => Math.floor(min + Math.random() * (max - min + 1));

const GREET = /^\s*(hola|hl)[\s!¡.,?¿]*$/i;

const lastAt = new Map();
const busy = new Set();

// true si todavía está en espera; si ya pasó el tiempo, marca el momento actual y devuelve false
function cooling(key, ms) {
  const now = Date.now();
  if (now - (lastAt.get(key) || 0) < ms) return true;
  lastAt.set(key, now);
  if (lastAt.size > 2000) {
    for (const [k, t] of lastAt) if (now - t > 10 * 60 * 1000) lastAt.delete(k);
  }
  return false;
}

// ---------- Audio de saludo ----------
let cache = { url: '', buf: null };

function settings() {
  return db.get('settings', {});
}

function greetingUrl() {
  return settings().greetingUrl || config.greeting.audioUrl || '';
}

function resetGreetingCache() {
  cache = { url: '', buf: null };
}

// Descarga el audio del link, lo convierte a nota de voz y lo guarda en memoria
async function greetingVoice() {
  const url = greetingUrl();
  if (!url) return null;
  if (cache.url === url && cache.buf) return cache.buf;

  const raw = await fetchBuffer(url, { maxBytes: 10 * 1024 * 1024 });
  const ogg = await toVoiceNote(raw, null, 30);
  cache = { url, buf: ogg };
  return ogg;
}

// ¿Le hablan al bot? (lo mencionan o responden a un mensaje suyo)
function addressedToBot(sock, msg) {
  const ctx = getContext(msg.message);
  if (!ctx) return false;
  const botNums = [sock.user && sock.user.id, sock.user && sock.user.lid].filter(Boolean).map(jidToNumber);
  const mentioned = (ctx.mentionedJid || []).map(jidToNumber);
  return mentioned.some((n) => botNums.includes(n)) || botNums.includes(jidToNumber(ctx.participant));
}

async function humanPause(sock, msg, from, mode, ms) {
  try {
    await sleep(rand(800, 1800));
    await sock.readMessages([msg.key]);
    await sleep(rand(300, 800));
    await sock.sendPresenceUpdate(mode, from);
    await sleep(ms);
  } catch {}
}

async function handleAuto(sock, msg) {
  if (!msg || !msg.message || !msg.key || msg.key.fromMe) return;

  const from = msg.key.remoteJid;
  if (!from || from === 'status@broadcast' || from.endsWith('@newsletter') || from.endsWith('@broadcast')) return;

  const ts = Number(msg.messageTimestamp) || 0;
  if (ts && Math.floor(Date.now() / 1000) - ts > 30) return;

  const text = extractText(msg.message).trim();
  if (!text) return;

  // Los comandos los maneja el handler normal
  if (config.prefix.some((p) => text.startsWith(p))) return;

  const settingsChat = getGroup(from);
  if (!settingsChat.saludo && !settingsChat.ai) return;

  await ensureSenderKnown(sock, msg);
  const senderJid = getSenderJid(sock, msg);
  const number = jidToNumber(senderJid);
  const isGroup = from.endsWith('@g.us');
  const isOwner = isOwnerNumber(number);

  // ---------- Saludo con audio ----------
  if (settingsChat.saludo && GREET.test(text) && greetingUrl()) {
    if (cooling('g:' + from, config.greeting.chatCooldownMs)) return;
    if (cooling('gu:' + from + number, config.greeting.userCooldownMs)) return;

    try {
      const voice = await greetingVoice();
      if (!voice) return;
      await humanPause(sock, msg, from, 'recording', rand(1500, 3000));
      await sock.sendMessage(from, { audio: voice, mimetype: 'audio/ogg; codecs=opus', ptt: true }, { quoted: msg });
      await sock.sendPresenceUpdate('paused', from).catch(() => {});
    } catch (err) {
      console.error('[SALUDO]', err.message);
    }
    return;
  }

  // ---------- IA conversacional ----------
  if (settingsChat.ai) {
    if (!config.ai.apiKey) return;
    if (isGroup && config.ai.groupMode === 'mention' && !addressedToBot(sock, msg)) return;
    if (busy.has(from)) return;
    if (cooling('a:' + from, config.ai.chatCooldownMs)) return;
    if (!isOwner && cooling('au:' + from + number, config.ai.userCooldownMs)) return;
    if (!isOwner && !withinDaily(number)) return;

    busy.add(from);
    try {
      const user = getUser(number);
      const name = String(msg.pushName || user.name || 'Usuario').replace(/[\[\]\n]/g, '').slice(0, 25);

      await humanPause(sock, msg, from, 'composing', 200);

      const reply = await answer({
        chat: from,
        name,
        text: text.slice(0, 1000),
        persona: settingsChat.aiPrompt || '',
        isGroup,
      });

      await sleep(Math.min(reply.length * 25, 3500));
      await sock.sendPresenceUpdate('paused', from).catch(() => {});
      await sock.sendMessage(from, { text: reply }, isGroup ? { quoted: msg } : {});
    } catch (err) {
      console.error('[IA]', err.message);
    } finally {
      busy.delete(from);
    }
  }
}

module.exports = { handleAuto, resetGreetingCache, greetingVoice, greetingUrl };
