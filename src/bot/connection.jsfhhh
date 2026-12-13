const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  Browsers,
} = require('@whiskeysockets/baileys');
const pino = require('pino');
const path = require('path');
const fs = require('fs');
const config = require('../config');
const { handleReaction } = require('./reactkick');
const db = require('../database/db');
const { resumeBans } = require('./bans');
const { useMongoAuthState } = require('../database/mongoAuth');
const { handleMessage } = require('./handlers');
const { moderate, resumePending } = require('./moderation');
const { handleParticipants } = require('./events');
const { restoreSubBots } = require('./subbots');
const { invalidate } = require('../utils/groups');
const { cacheViewOnce, startWarmup } = require('../utils/viewonce');
const { autoReact } = require('../utils/stickerReact');
const { handleAuto } = require('./autoreply');
const { trackActivity } = require('./activity');
const { startMaletin } = require('./maletin');

const logger = pino({ level: 'silent' });
const SESSION_PATH = path.resolve(process.cwd(), config.sessionDir);

let sock = null;
let starting = false; // true SOLO mientras se crea el socket
let status = 'disconnected'; // disconnected | connecting | waiting_pairing | connected
let lastQR = null;
let manualReset = false;
let reconnectAttempts = 0;
let reconnectTimer = null;
let stopped = false; // true cuando hay otra instancia usando la sesión (440)
let openedAt = 0;
let authSaveChain = Promise.resolve(); // guardado de credenciales en orden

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

// ---------- Sesión: MongoDB (o archivos si no hay MONGO_URI) ----------
async function loadAuth() {
  await db.init();
  if (db.usingMongo()) return useMongoAuthState(db.authCollection());

  if (!fs.existsSync(SESSION_PATH)) fs.mkdirSync(SESSION_PATH, { recursive: true });
  return useMultiFileAuthState(SESSION_PATH);
}

async function clearSession() {
  if (db.usingMongo()) {
    await db.authCollection().deleteMany({});
  } else {
    fs.rmSync(SESSION_PATH, { recursive: true, force: true });
  }
}

// Cierra el socket anterior por completo antes de crear uno nuevo
function destroySocket() {
  if (!sock) return;
  const old = sock;
  sock = null;
  try {
    old.ev.removeAllListeners();
  } catch {}
  try {
    old.ws.removeAllListeners();
    old.ws.close();
  } catch {}
}

function scheduleReconnect(delayMs) {
  if (reconnectTimer) clearTimeout(reconnectTimer);
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    startBot().catch((e) => console.error('Error reconectando:', e.message));
  }, delayMs);
}

async function startBot() {
  if (starting || stopped) return sock;
  starting = true;
  status = 'connecting';

  try {
    // Espera a que termine el último guardado de credenciales (importante tras el reinicio 515)
    await authSaveChain;

    const { state, saveCreds } = await loadAuth();

    let version;
    try {
      const latest = await fetchLatestBaileysVersion();
      version = latest.version;
    } catch {
      console.log('⚠️ No se pudo obtener la última versión de WhatsApp Web, uso la predeterminada.');
    }

    destroySocket();

    const created = makeWASocket({
      ...(version ? { version } : {}),
      logger,
      printQRInTerminal: false,
      // Perfil recomendado para que WhatsApp acepte la vinculación por código
      browser: Browsers.ubuntu('Chrome'),
      auth: state,
      markOnlineOnConnect: false,
      syncFullHistory: false,
      generateHighQualityLinkPreview: false,
    });

    sock = created;
    starting = false;

    created.ev.on('creds.update', () => {
      authSaveChain = authSaveChain
        .then(() => saveCreds())
        .catch((e) => console.error('Error guardando credenciales:', e.message));
    });

    created.ev.on('connection.update', async (update) => {
      if (created !== sock) return; // ignora eventos de sockets viejos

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
        pairingInProgress = false;
        reconnectAttempts = 0;
        openedAt = Date.now();
        console.log(`✅ ${config.botName} conectado como ${created.user && created.user.id}`);
        startWarmup();

        // Reabre grupos que quedaron cerrados por antispam si el bot se reinició
        resumePending(created).catch(() => {});
        resumeBans(created).catch((e) => console.error('Error retomando bans:', e.message));
        restoreSubBots().catch((e) => console.error('Error restaurando sub-bots:', e.message));
        // Maletines con dinero cada ~20 minutos (una sola vez por ejecución)
        startMaletin();
      }

      if (connection === 'close') {
        const err = lastDisconnect && lastDisconnect.error;
        const code = err && err.output ? err.output.statusCode : 0;
        const uptime = openedAt ? Math.round((Date.now() - openedAt) / 1000) : 0;

        status = 'disconnected';
        lastQR = null;
        starting = false;
        console.log(`🔌 Conexión cerrada (código ${code}).`);
        console.log('   Motivo:', err && err.message);
        console.log('   Datos:', JSON.stringify(err && err.data));
        if (uptime) console.log(`   Estuvo conectado ${uptime}s antes de cerrarse.`);
        openedAt = 0;

        if (manualReset) return;

        // 515: WhatsApp pide reiniciar justo después de vincular. Es normal.
        if (code === DisconnectReason.restartRequired) {
          console.log('🔁 Reinicio requerido por WhatsApp (normal tras vincular).');
          return scheduleReconnect(rand(500, 1200));
        }

        // 401: sesión cerrada desde el teléfono o rechazada
        if (code === DisconnectReason.loggedOut) {
          console.log('🚪 Sesión cerrada. Se borra y se espera una nueva vinculación.');
          pairingInProgress = false;
          try {
            await authSaveChain;
            await clearSession();
          } catch (e) {
            console.error('Error borrando la sesión:', e.message);
          }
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

    // Mantiene fresca la información de los grupos
    created.ev.on('group-participants.update', (update) => {
      handleParticipants(created, update).catch((e) => console.error('Error en bienvenida/despedida:', e.message));
    });

    created.ev.on('groups.update', (updates) => {
      for (const u of updates || []) if (u && u.id) invalidate(u.id);
    });

    created.ev.on('messages.upsert', async ({ messages, type }) => {
      if (type !== 'notify') return;
      for (const msg of messages) {
        // Guarda los mensajes de "ver una vez" (solo tras el calentamiento, con pausa aleatoria)
        cacheViewOnce(created, msg).catch(() => {});

        // Auto reacción con sticker (solo chats con ".rstc auto on")
        autoReact(created, msg).catch(() => {});

        // Antilink y antispam
        moderate(created, msg).catch((e) => console.error('Error en moderación:', e.message));
        // Registro de actividad (para .fantasmas)
        try {
          trackActivity(created, msg);
        } catch {}

        // Respuesta de audio a "hola" y IA conversacional (solo chats con .saludo on / .ia on)
        handleAuto(created, msg).catch((e) => console.error('Error en respuestas automáticas:', e.message));
        // Expulsar con reacción (solo grupos con ".reactkick on"
        handleReaction(created, msg).catch((e) => console.error('Error en reactkick:', e.message));
        try {
          await handleMessage(created, msg);
        } catch (err) {
          console.error('Error en handler:', err);
        }
      }
    });

    return sock;
  } catch (err) {
    starting = false;
    status = 'disconnected';
    console.error('Error iniciando el bot:', err.message);

    // Reintenta solo (por ejemplo si MongoDB tardó en responder)
    if (!manualReset && !stopped) {
      reconnectAttempts += 1;
      scheduleReconnect(Math.min(5000 * 2 ** (reconnectAttempts - 1), 60000) + rand(0, 2000));
    }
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
    console.error('Error pidiendo el código:', err && err.message);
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
    await authSaveChain;
    await clearSession();
  } finally {
    sock = null;
    starting = false;
    stopped = false;
    status = 'disconnected';
    lastQR = null;
    pairingInProgress = false;
    reconnectAttempts = 0;
    openedAt = 0;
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
