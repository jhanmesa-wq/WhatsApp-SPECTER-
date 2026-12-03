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
const SESSION_PATH = path.resolve(process.cwd(), config.sessionDir);

let sock = null;
let starting = false;
let status = 'disconnected'; // disconnected | connecting | waiting_pairing | connected
let lastQR = null;
let manualReset = false;
let reconnectAttempts = 0;
let reconnectTimer = null;
let stopped = false; // true cuando hay otra instancia usando la sesión (440)

// Control de códigos de vinculación
let lastPairAt = 0;
let pairTimes = [];
let pairingInProgress = false;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = (min, max) => Math.floor(min + Math.random() * (max - min + 1));

function getStatus() {
  return status;
}

function getLastQR() {
  return lastQR;
}

function getSocket() {
  return sock;
}

// Cierra el socket anterior por completo antes de crear uno nuevo (evita sockets duplicados)
function destroySocket() {
  if (!sock) return;
  try {
    sock.ev.removeAllListeners();
  } catch {}
  try {
    sock.ws.removeAllListeners();
    sock.ws.close();
  } catch {}
  sock = null;
}

function scheduleReconnect(delayMs) {
  if (reconnectTimer) clearTimeout(reconnectTimer);
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    startBot().catch((e) => {
      console.error('Error reconectando:', e.message);
      scheduleReconnect(Math.min(5000 * 2 ** reconnectAttempts, 60000));
    });
  }, delayMs);
}

async function startBot() {
  if (starting || stopped) return sock;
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

    destroySocket();

    sock = makeWASocket({
      ...(version ? { version } : {}),
      logger,
      printQRInTerminal: false,
      // Perfil recomendado para que WhatsApp acepte la vinculación por código
      browser: Browsers.ubuntu('Chrome'),
      auth: {
        creds: state.creds,
        keys: makeCacheableSignalKeyStore(state.keys, logger),
      },
      // Comportamiento de cliente normal
      markOnlineOnConnect: false,
      syncFullHistory: false,
      generateHighQualityLinkPreview: false,
      emitOwnEvents: true,
      fireInitQueries: true,
      keepAliveIntervalMs: 30000,
      connectTimeoutMs: 60000,
      retryRequestDelayMs: 350,
      maxMsgRetryCount: 3,
      getMessage: async () => undefined,
    });

    const current = sock;

    current.ev.on('creds.update', saveCreds);

    current.ev.on('connection.update', async (update) => {
      if (current !== sock) return; // ignora eventos de sockets viejos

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
        starting = false;
        pairingInProgress = false;
        reconnectAttempts = 0;
        console.log(`✅ ${config.botName} conectado como ${current.user && current.user.id}`);
      }

      if (connection === 'close') {
        const code =
          lastDisconnect && lastDisconnect.error && lastDisconnect.error.output
            ? lastDisconnect.error.output.statusCode
            : 0;

        status = 'disconnected';
        lastQR = null;
        starting = false;
        console.log(`🔌 Conexión cerrada (código ${code}).`);

        if (manualReset) return;

        // 515: WhatsApp pide reiniciar justo después de vincular. Es normal. Se conserva la sesión.
        if (code === DisconnectReason.restartRequired) {
          console.log('🔁 Reinicio requerido por WhatsApp (normal tras vincular).');
          return scheduleReconnect(rand(500, 1200));
        }

        // 401: sesión cerrada desde el teléfono o rechazada
        if (code === DisconnectReason.loggedOut) {
          console.log('🚪 Sesión cerrada. Se borra y se espera una nueva vinculación.');
          pairingInProgress = false;
          fs.rmSync(SESSION_PATH, { recursive: true, force: true });
          reconnectAttempts = 0;
          return scheduleReconnect(rand(3000, 5000));
        }

        // 440: otra instancia está usando esta misma sesión. NO reconectar en bucle.
        if (code === DisconnectReason.connectionReplaced) {
          stopped = true;
          console.log(
            '⛔ La sesión se abrió en otra instancia (440). Detengo la reconexión para no entrar en bucle. Revisa que solo haya UNA instancia corriendo y reinicia el servicio.'
          );
          return;
        }

        // Otros cierres: reconexión con espera creciente y aleatoria
        reconnectAttempts += 1;
        const base = Math.min(3000 * 2 ** (reconnectAttempts - 1), 60000);
        const delay = base + rand(0, 2000);
        console.log(`⏳ Reintento #${reconnectAttempts} en ${Math.round(delay / 1000)}s`);
        scheduleReconnect(delay);
      }
    });

    current.ev.on('messages.upsert', async ({ messages, type }) => {
      if (type !== 'notify') return;
      for (const msg of messages) {
        // Guarda los mensajes de "ver una vez" apenas llegan (para el comando .ver)
        cacheViewOnce(current, msg).catch(() => {});

        try {
          await handleMessage(current, msg);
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
async function waitForPairingReady(timeoutMs = 25000) {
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

  if (stopped) {
    throw new Error('El bot está detenido porque la sesión se abrió en otra instancia. Reinicia el servicio.');
  }

  // Límites: demasiados códigos seguidos es de lo que más vigila WhatsApp
  const now = Date.now();
  pairTimes = pairTimes.filter((t) => now - t < 60 * 60 * 1000);

  const wait = config.pairing.cooldownMs - (now - lastPairAt);
  if (wait > 0) {
    throw new Error(`Espera ${Math.ceil(wait / 1000)} segundos antes de pedir otro código.`);
  }
  if (pairTimes.length >= config.pairing.maxPerHour) {
    throw new Error('Pediste demasiados códigos en la última hora. Espera un rato antes de intentar de nuevo.');
  }

  if (!sock) await startBot();

  if (status === 'connected' || (sock && sock.authState && sock.authState.creds.registered)) {
    throw new Error('Ya hay un WhatsApp vinculado. Pulsa "Reiniciar sesión" si quieres vincular otro.');
  }

  const ready = await waitForPairingReady();
  if (!ready) {
    throw new Error('Ya hay un WhatsApp vinculado. Pulsa "Reiniciar sesión" si quieres vincular otro.');
  }

  // Pausa variable antes de pedir el código (un cliente real no lo pide al milisegundo)
  await sleep(rand(config.pairing.readyDelay[0], config.pairing.readyDelay[1]));

  if (!sock || status !== 'waiting_pairing') {
    throw new Error('La conexión cambió mientras se generaba el código. Intenta de nuevo.');
  }

  lastPairAt = Date.now();
  pairTimes.push(lastPairAt);
  pairingInProgress = true;

  let raw;
  try {
    raw = await sock.requestPairingCode(clean);
  } catch (err) {
    pairingInProgress = false;
    throw new Error('WhatsApp no aceptó la solicitud del código. Espera unos minutos e intenta de nuevo.');
  }

  const formatted = raw.match(/.{1,4}/g).join('-');
  console.log(`🔑 Código de vinculación para ${clean}: ${formatted}`);
  return formatted;
}

async function resetSession() {
  manualReset = true;
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  try {
    if (sock) {
      const old = sock;
      try {
        await old.logout();
      } catch {}
      destroySocket();
    }
  } finally {
    sock = null;
    starting = false;
    stopped = false;
    status = 'disconnected';
    lastQR = null;
    pairingInProgress = false;
    reconnectAttempts = 0;
    fs.rmSync(SESSION_PATH, { recursive: true, force: true });
    await sleep(rand(1500, 2500));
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
