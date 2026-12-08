const db = require('../database/db');
const config = require('../config');

const TZ = process.env.BOT_TIMEZONE || 'America/Lima';

const store = () => db.get('economy', {});
const save = () => db.save('economy');

// Cuenta de un usuario (se crea la primera vez)
function account(number) {
  const s = store();
  if (!s[number]) s[number] = { wallet: 0, bank: 0, lastDaily: '', dailyCount: 0, cd: {} };
  const a = s[number];
  if (!a.cd) a.cd = {};
  return a;
}

// Cuenta existente (sin crearla)
function existing(number) {
  return store()[number] || null;
}

const money = (n) => `S/ ${Math.round(n).toLocaleString('es-PE')}`;

// Fecha de hoy (AAAA-MM-DD) en la zona horaria del bot
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ });

const rand = (min, max) => Math.floor(min + Math.random() * (max - min + 1));

function cooldownLeft(acc, cmd) {
  return Math.max(0, (acc.cd[cmd] || 0) + config.economy.cooldownMs - Date.now());
}

function startCooldown(acc, cmd) {
  acc.cd[cmd] = Date.now();
}

function timeText(ms) {
  const s = Math.ceil(ms / 1000);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return m ? `${m}m ${r}s` : `${r}s`;
}

// Usuarios ordenados por dinero total (cartera + banco)
function ranking() {
  return Object.entries(store())
    .map(([number, a]) => ({ number, total: (a.wallet || 0) + (a.bank || 0) }))
    .filter((x) => x.total > 0)
    .sort((a, b) => b.total - a.total);
}

// "500", "1.500", "all" -> número (o null si no es válido)
function parseAmount(raw, available) {
  const t = String(raw || '').toLowerCase().replace(/[.,_\s]/g, '');
  if (['all', 'todo', 'todas', 'max'].includes(t)) return available;
  if (!/^\d+$/.test(t)) return null;
  return parseInt(t, 10);
}

module.exports = {
  account,
  existing,
  save,
  money,
  today,
  rand,
  cooldownLeft,
  startCooldown,
  timeText,
  ranking,
  parseAmount,
};
