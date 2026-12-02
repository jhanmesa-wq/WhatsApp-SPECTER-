const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  Browsers,
} = require('@whiskeysockets/baileys');
const pino = require('pino');
const path = require('path');
const fs = require('fs');
const config = require('../config');
const { handleMessage } = require('./handlers');
const { cacheViewOnce } = require('../utils/viewonce');

const logger = pino({ level: 'silent' });
const SESSION_PATH = path.join(process.cwd(), config.sessionDir);

let sock = null;
let starting = false;
let status = 'disconnected'; // disconnected | connecting | waiting_pairing | connected
let lastQR = null;
let manualReset = false;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function getStatus() {
  return status;
}

function getLastQR() {
  return lastQR;
}

function getSocket() {
  return sock;
}

async function startBot() {
  if (starting) return sock;
  starting = true;
  status = 'connecting';

  try {
    if (!fs.existsSync(SESSION_PATH)) fs.mkdirSync(SESSION_PATH, { recursive: true });

    const { state, saveCreds } = await useMultiFileAuthState(SESSION_PATH);

    let version;
    try {
      const latest = await fetchLatestBaileysVersion();
      version = latest.version;
    } catch {
      console.log('⚠️ No se pudo obtener la última versión de WhatsApp Web, uso la predeterminada.');
    }

    sock = makeWASocket({
      ...(version ? { version } : {}),
      logger,
      printQRInTerminal: false,
      // Necesario para que funcione la vinculación por código
      browser: Browsers.ubuntu('Chrome'),
      auth: {
        creds: state.creds,
        keys: makeCacheableSignalKeyStore(state.keys, logger),
      },
      markOnlineOnConnect: false,
      syncFullHistory: false,
      generateHighQualityLinkPreview: false,
    });

    sock.ev.on('creds.update', saveCreds);
    
    sock.ev.on('connection.update', async (update) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        lastQR = qr;
        status = 'waiting_pairing';
      }

      if (connection === 'connecting' && status !== 'waiting_pairing') {
        status = 'connecting';
      }

      if (connection === 'open') {
        status = 'connected';
        lastQR = null;
        console.log(`✅ ${config.botName} conectado como ${sock.user && sock.user.id}`);
      }

      if (connection === 'close') {
        const code =
          lastDisconnect && lastDisconnect.error && lastDisconnect.error.output
            ? lastDisconnect.error.output.statusCode
            : 0;
        const loggedOut = code === DisconnectReason.loggedOut;

        status = 'disconnected';
        lastQR = null;
        starting = false;
        console.log(`🔌 Conexión cerrada (código ${code}).`);

        if (manualReset) return;

        if (loggedOut) {
          console.log('🚪 Sesión cerrada desde el teléfono. Borrando sesión...');
          fs.rmSync(SESSION_PATH, { recursive: true, force: true });
        }

        await sleep(loggedOut ? 2000 : 3000);
        startBot().catch((e) => console.error('Error reconectando:', e));
      }
    });

    sock.ev.on('messages.upsert', async ({ messages, type }) => {
      if (type !== 'notify') return;
      for (const msg of messages) {
        // Guarda los mensajes de "ver una vez" apenas llegan (para el comando .ver)
        cacheViewOnce(sock, msg).catch(() => {});

        try {
          await handleMessage(sock, msg);
        } catch (err) {
          console.error('Error en handler:', err);
        }
      }
    });

    return sock;
  } catch (err) {
    starting = false;
    status = 'disconnected';
    throw err;
  }
}

// Espera a que el socket esté listo para pedir el código
async function waitForPairingReady(timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (status === 'waiting_pairing') return true;
    if (status === 'connected') return false;
    await sleep(500);
  }
  throw new Error('El bot tardó demasiado en estar listo. Intenta de nuevo en unos segundos.');
}

async function requestPairing(number) {
  const clean = String(number || '').replace(/\D/g, '');
  if (clean.length < 8 || clean.length > 15) {
    throw new Error('Número inválido. Usa código de país y solo dígitos.');
  }

  if (!sock) await startBot();

  if (status === 'connected' || (sock.authState && sock.authState.creds.registered)) {
    throw new Error('Ya hay un WhatsApp vinculado. Pulsa "Reiniciar sesión" si quieres vincular otro.');
  }

  const ready = await waitForPairingReady();
  if (!ready) {
    throw new Error('Ya hay un WhatsApp vinculado. Pulsa "Reiniciar sesión" si quieres vincular otro.');
  }

  const raw = await sock.requestPairingCode(clean);
  const formatted = raw.match(/.{1,4}/g).join('-');
  console.log(`🔑 Código de vinculación para ${clean}: ${formatted}`);
  return formatted;
}

async function resetSession() {
  manualReset = true;
  try {
    if (sock) {
      try {
        sock.ev.removeAllListeners();
        sock.ws.close();
      } catch {}
      try {
        await sock.logout();
      } catch {}
    }
  } finally {
    sock = null;
    starting = false;
    status = 'disconnected';
    lastQR = null;
    fs.rmSync(SESSION_PATH, { recursive: true, force: true });
    await sleep(1000);
    manualReset = false;
    await startBot();
  }
}

module.exports = {
  startBot,
  requestPairing,
  resetSession,
  getStatus,
  getLastQR,
  getSocket,
};
