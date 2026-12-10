const config = require('../config');
const db = require('../database/db');
const { getMeta } = require('../utils/groups');

const drops = new Map();   // grupo -> { amount, expiresAt, claimed, timer }
const ended = new Map();   // grupo -> { type, who, amount, at } (para avisar a quien llega tarde)
let started = false;

const money = (n) => `S/ ${Math.round(n).toLocaleString('es-PE')}`;

function currentSock() {
  try {
    return require('./connection').getSocket();
  } catch {
    return null;
  }
}

function enabledGroups() {
  const all = db.get('groups', {});
  return Object.entries(all)
    .filter(([jid, s]) => jid.endsWith('@g.us') && s && s.maletin)
    .map(([jid]) => jid);
}

function randomAmount() {
  const { min, max, step } = config.maletin;
  const steps = Math.floor((max - min) / step);
  return min + Math.floor(Math.random() * (steps + 1)) * step;
}

// Maletín disponible ahora mismo en un grupo (o null)
function activeDrop(groupJid) {
  const d = drops.get(groupJid);
  if (!d || d.claimed || Date.now() > d.expiresAt) return null;
  return d;
}

function lastEnded(groupJid) {
  const e = ended.get(groupJid);
  return e && Date.now() - e.at < 10 * 60 * 1000 ? e : null;
}

async function spawnDrop(sock, groupJid) {
  if (activeDrop(groupJid)) return false;

  const amount = randomAmount();
  const mins = Math.round(config.maletin.expireMs / 60000);
  const cmd = `${config.prefix[0]}agarrar`;

  const d = { amount, expiresAt: Date.now() + config.maletin.expireMs, claimed: false, timer: null };
  drops.set(groupJid, d); // se registra antes de enviar, por si alguien responde muy rápido

  try {
    await sock.sendMessage(groupJid, {
      text:
`💼 *¡APARECIÓ UN MALETÍN!*

Contiene *${money(amount)}* 💰

⚡ El más rápido en escribir *${cmd}* se lo lleva.
⏳ Vence en ${mins} minutos.`,
    });
  } catch (err) {
    drops.delete(groupJid);
    console.error('[MALETIN] No pude enviar el aviso:', err.message);
    return false;
  }

  d.timer = setTimeout(() => {
    if (drops.get(groupJid) !== d || d.claimed) return;
    drops.delete(groupJid);
    ended.set(groupJid, { type: 'expired', who: null, amount, at: Date.now() });
    const s = currentSock();
    if (s) {
      s.sendMessage(groupJid, { text: `⌛ El maletín de *${money(amount)}* desapareció. Nadie lo agarró a tiempo.` }).catch(() => {});
    }
  }, config.maletin.expireMs);

  return true;
}

// Quien llega primero se lo lleva. Devuelve el monto o null si no hay maletín.
function claim(groupJid, who) {
  const d = activeDrop(groupJid);
  if (!d) return null;
  d.claimed = true;
  clearTimeout(d.timer);
  drops.delete(groupJid);
  ended.set(groupJid, { type: 'claimed', who, amount: d.amount, at: Date.now() });
  return d.amount;
}

// Cada ~20 minutos elige UN grupo al azar (entre los que lo tienen activado)
async function tick() {
  try {
    const sock = currentSock();
    if (!sock || !sock.user) return;

    const list = enabledGroups()
      .filter((j) => !activeDrop(j))
      .sort(() => Math.random() - 0.5);

    for (const jid of list) {
      try {
        await getMeta(sock, jid); // confirma que el bot sigue en ese grupo
      } catch {
        continue;
      }
      await spawnDrop(sock, jid);
      return;
    }
  } catch (err) {
    console.error('[MALETIN]', err.message);
  }
}

function scheduleNext() {
  const { everyMs, jitterMs } = config.maletin;
  const delay = Math.max(60 * 1000, everyMs + Math.floor((Math.random() * 2 - 1) * jitterMs));
  const t = setTimeout(async () => {
    await tick();
    scheduleNext();
  }, delay);
  if (t.unref) t.unref();
}

// Se llama una sola vez cuando el bot principal conecta
function startMaletin() {
  if (started) return;
  started = true;
  scheduleNext();
  console.log(`💼 Maletines activados: uno cada ~${Math.round(config.maletin.everyMs / 60000)} minutos en grupos con ".maletin on".`);
}

module.exports = { startMaletin, spawnDrop, claim, activeDrop, lastEnded, money };
