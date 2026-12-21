const fs = require('fs');
const path = require('path');
const pino = require('pino');
const { default: makeWASocket, useMultiFileAuthState, fetchLatestBaileysVersion, DisconnectReason, Browsers } = require('@whiskeysockets/baileys');
const config = require('../config');
const db = require('../database/db');

let sock = null;
let status = 'disconnected';
let lastQR = null;
let pairingCode = null;
let reconnectTimer = null;

function getStatus() { return status; }
function getLastQR() { return lastQR; }
function getSocket() { return sock; }
function getPairingCode() { return pairingCode; }

function authDir() {
  const role = process.env.SPECTER_ROLE === 'worker' ? 'worker' : 'main';
  const slot = process.env.SUBBOT_SLOT || '';
  let dir = 'sessions';
  if (role === 'worker') dir = `sessions_sub/subbot_${slot}`;
  const full = path.join(process.cwd(), dir);
  if (!fs.existsSync(full)) fs.mkdirSync(full, { recursive: true });
  return full;
}

async function requestPairing(number) {
  if (!sock) throw new Error('Socket no iniciado');
  const clean = String(number).replace(/\D/g, '');
  if (!/^\d{8,15}$/.test(clean)) throw new Error('Número inválido');
  try {
    const code = await sock.requestPairingCode(clean);
    pairingCode = code;
    return code;
  } catch (e) {
    if (e && e.message && e.message.includes('already')) return pairingCode || 'YA_VINCULADO';
    throw e;
  }
}

async function resetSession() {
  try { if (sock) { await sock.logout().catch(() => {}); sock.ev.removeAllListeners(); } } catch {}
  sock = null; lastQR = null; status = 'disconnected';
  const dir = authDir();
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
  await startBot();
}

async function startBot() {
  await db.init();
  const { state, saveCreds } = await useMultiFileAuthState(authDir());
  const { version } = await fetchLatestBaileysVersion();
  sock = makeWASocket({
    version,
    auth: state,
    logger: pino({ level: 'silent' }),
    browser: Browsers.macOS('SPECTER'),
    printQRInTerminal: false,
    syncFullHistory: false,
    markOnlineOnConnect: true,
    generateHighQualityLinkPreview: true,
  });
  sock.ev.on('creds.update', saveCreds);
  sock.isSubBot = process.env.SPECTER_ROLE === 'worker';

  sock.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect, qr } = update;
    if (qr) { lastQR = qr; status = 'waiting_qr'; }
    if (connection === 'open') {
      status = 'connected';
      lastQR = null;
      console.log(`✅ [${config.botName}] Conectado como ${sock.user?.id || ''}`);
      try {
        const { registerHandlers } = require('./handlers');
        registerHandlers(sock);
      } catch (e) { console.error('Error registrando handlers:', e.message); }
    }
    if (connection === 'close') {
      const code = lastDisconnect?.error?.output?.statusCode;
      const shouldReconnect = code !== DisconnectReason.loggedOut;
      status = code === DisconnectReason.loggedOut ? 'logged_out' : 'disconnected';
      console.log(`⚠️ Conexión cerrada, código: ${code}, reconectar: ${shouldReconnect}`);
      if (shouldReconnect) {
        clearTimeout(reconnectTimer);
        reconnectTimer = setTimeout(() => startBot().catch(console.error), 3000);
      }
    }
    if (connection === 'connecting') status = 'connecting';
    if (connection === 'open') status = 'connected';
    if (!connection && !qr) status = 'waiting_pairing';
  });

  sock.ev.on('call', async (calls) => {
    try {
      const { handleCall } = require('./handlers');
      for (const c of calls) await handleCall(sock, c);
    } catch {}
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;
    try {
      const { handleMessage } = require('./handlers');
      for (const m of messages) await handleMessage(sock, m);
    } catch (e) { console.error('handleMessage error:', e.message); }
  });

  return sock;
}

module.exports = { startBot, getStatus, getLastQR, resetSession, getSocket, requestPairing, getPairingCode };
