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
const db = require('../database/db');
const { useMongoAuthState } = require('../database/mongoAuth');
const { bindSocket, onMessage: groupMessage } = require('./groupFeatures');

const logger = pino({ level: 'silent' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = (min, max) => Math.floor(min + Math.random() * (max - min + 1));

const bots = new Map();     // número -> entrada del sub-bot
const requests = new Map(); // número -> marcas de tiempo de códigos pedidos
let restored = false;

// ---------- Utilidades ----------
function mainSock() {
  try {
    return require('./connection').getSocket();
  } catch {
    return null;
  }
}

function mainNumber() {
  const s = mainSock();
  return s && s.user ? String(s.user.id).split('@')[0].split(':')[0] : '';
}

function registry() {
  return db.get('subbots', {});
}
function hasSub(number) {
  return Boolean(bots.get(number) || registry()[number]);
}

function makeEntry(number, notify) {
  return {
    number,
    sock: null,
    status: 'connecting', // connecting | waiting_pairing | connected | disconnected
    starting: false,
    stopped: false,
    everConnected: false,
    attempts: 0,
    reconnectTimer: null,
    linkTimer: null,
    saveChain: Promise.resolve(),
    notify: notify || null,
  };
}

// ---------- Sesión de cada sub-bot (una colección de Mongo por número) ----------
async function loadAuth(number) {
  await db.init();
  if (db.usingMongo()) return useMongoAuthState(db.collection(`sub_${number}`));

  const dir = path.resolve(process.cwd(), 'sessions_sub', number);
  fs.mkdirSync(dir, { recursive: true });
  return useMultiFileAuthState(dir);
}

async function clearAuth(number) {
  if (db.usingMongo()) {
    await db.collection(`sub_${number}`).deleteMany({});
  } else {
    fs.rmSync(path.resolve(process.cwd(), 'sessions_sub', number), { recursive: true, force: true });
  }
}

function destroy(entry) {
  const old = entry.sock;
  entry.sock = null;
  if (!old) return;
  try {
    old.ev.removeAllListeners();
  } catch {}
  try {
    old.ws.removeAllListeners();
    old.ws.close();
  } catch {}
}

function scheduleRestart(entry, delayMs) {
  if (entry.reconnectTimer) clearTimeout(entry.reconnectTimer);
  entry.reconnectTimer = setTimeout(() => {
    entry.reconnectTimer = null;
    startSub(entry.number, entry).catch((e) => console.error(`[SUBBOT ${entry.number}] Error reconectando:`, e.message));
  }, delayMs);
}

// ---------- Crear / reconectar el socket de un sub-bot ----------
async function startSub(number, entry) {
  if (entry.starting || entry.stopped) return;
  entry.starting = true;
  entry.status = 'connecting';

  try {
    await entry.saveChain;
    const { state, saveCreds } = await loadAuth(number);

    let version;
    try {
      version = (await fetchLatestBaileysVersion()).version;
    } catch {}

    destroy(entry);

    const created = makeWASocket({
      ...(version ? { version } : {}),
      logger,
      printQRInTerminal: false,
      browser: Browsers.ubuntu('Chrome'),
      auth: state,
      markOnlineOnConnect: false,
      syncFullHistory: false,
      generateHighQualityLinkPreview: false,
    });

    // Marca para que los permisos de owner NO se den por escribir desde la propia cuenta
    created.isSubBot = true;
    created.subNumber = number;

    entry.sock = created;
    entry.starting = false;

    created.ev.on('creds.update', () => {
      entry.saveChain = entry.saveChain
        .then(() => saveCreds())
        .catch((e) => console.error(`[SUBBOT ${number}] Error guardando credenciales:`, e.message));
    });

    created.ev.on('connection.update', async (update) => {
      if (entry.sock !== created) return;

      const { connection, lastDisconnect, qr } = update;

      if (qr && !created.authState.creds.registered) {
        entry.status = 'waiting_pairing';
      }

      if (connection === 'open') {
        entry.status = 'connected';
        entry.everConnected = true;
        entry.attempts = 0;
        if (entry.linkTimer) clearTimeout(entry.linkTimer);

        const reg = registry();
        if (!reg[number]) {
          reg[number] = { date: new Date().toISOString() };
          db.save('subbots');
        }

        console.log(`✅ [SUBBOT ${number}] conectado como ${created.user && created.user.id}`);

        if (entry.notify) {
          const notify = entry.notify;
          entry.notify = null;
          notify(`✅ *Sub-bot conectado*\n\n@${number}, tu WhatsApp ya es un bot. Escribe el menú para ver los comandos.`).catch(() => {});
        }
      }

      if (connection === 'close') {
        entry.status = 'disconnected';
        entry.starting = false;

        const err = lastDisconnect && lastDisconnect.error;
        const code = err && err.output ? err.output.statusCode : 0;
        console.log(`🔌 [SUBBOT ${number}] cerrado (código ${code}): ${err && err.message}`);

        if (entry.stopped) return;

        // 515: reinicio normal justo después de vincular
        if (code === DisconnectReason.restartRequired) {
          return scheduleRestart(entry, rand(500, 1200));
        }

        // Nunca llegó a vincularse: el código expiró o falló, se limpia todo
        if (!entry.everConnected && !created.authState.creds.registered) {
          return removeSub(number, '⌛ El código expiró o no se completó la vinculación. Pide uno nuevo.');
        }

        // 401: el usuario quitó el dispositivo desde su teléfono
        if (code === DisconnectReason.loggedOut) {
          return removeSub(number, null);
        }

        // 440: la sesión se abrió en otra instancia; no reconectar en bucle
        if (code === DisconnectReason.connectionReplaced) {
          entry.stopped = true;
          console.log(`⛔ [SUBBOT ${number}] sesión abierta en otra instancia (440). Se detiene hasta el próximo reinicio.`);
          return;
        }

        entry.attempts += 1;
        const delay = Math.min(3000 * 2 ** (entry.attempts - 1), 60000) + rand(0, 2000);
        scheduleRestart(entry, delay);
      }
    });
    created.ev.on('messages.upsert', async ({ messages, type }) => {
      const { handleMessage } = require('./handlers');
      if (type !== 'notify') return;
      for (const msg of messages) {
        groupMessage(created, msg).catch((e) => console.error(`[SUBBOT ${number}] Error en funciones de grupo:`, e.message));
        try {
          await handleMessage(created, msg);
        } catch (err) {
          console.error(`[SUBBOT ${number}] Error en handler:`, err.message);
        }
      }
    });
    
  } catch (err) {
    entry.starting = false;
    entry.status = 'disconnected';
    throw err;
  }
}

// ---------- Quitar un sub-bot por completo ----------
async function removeSub(number, notifyText, { logout = false } = {}) {
  const entry = bots.get(number);

  if (entry) {
    entry.stopped = true;
    if (entry.linkTimer) clearTimeout(entry.linkTimer);
    if (entry.reconnectTimer) clearTimeout(entry.reconnectTimer);

    if (logout && entry.sock) {
      try {
        await entry.sock.logout();
      } catch {}
    }

    destroy(entry);
    bots.delete(number);

    try {
      await entry.saveChain;
    } catch {}

    if (notifyText && entry.notify) {
      const notify = entry.notify;
      entry.notify = null;
      notify(notifyText).catch(() => {});
    }
  }

  try {
    await clearAuth(number);
  } catch (err) {
    console.error(`[SUBBOT ${number}] Error borrando la sesión:`, err.message);
  }

  const reg = registry();
  if (reg[number]) {
    delete reg[number];
    db.save('subbots');
  }
}

// ---------- Pedir un código de vinculación ----------
async function requestSubCode(number, notify) {
  const cfg = config.subbots;

  if (!cfg.enabled) throw new Error('Los sub-bots están desactivados.');
  if (!/^\d{8,15}$/.test(number)) throw new Error('Número inválido. Usa código de país y solo dígitos.');
  if (number === mainNumber()) throw new Error('Ese es el número del bot principal.');

  const existing = bots.get(number);

  if (existing && existing.everConnected && !existing.stopped) {
    throw new Error('Ya tienes un sub-bot conectado. Usa el comando delcode si quieres desconectarlo.');
  }

  // Sesión guardada pero sin socket en memoria: se reconecta en vez de pedir otro código
  if (!existing && registry()[number]) {
    const entry = makeEntry(number, null);
    bots.set(number, entry);
    startSub(number, entry).catch((e) => console.error(`[SUBBOT ${number}]`, e.message));
    throw new Error('Ya tenías un sub-bot guardado y lo estoy reconectando. Espera un minuto. Si no responde, usa delcode y pide un código nuevo.');
  }

  const active = [...bots.values()].filter((e) => !e.stopped).length;
  if (!existing && active >= cfg.max) {
    throw new Error(`Se alcanzó el límite de sub-bots (${cfg.max}). Intenta más tarde.`);
  }

  // Límites de frecuencia
  const now = Date.now();
  const list = (requests.get(number) || []).filter((t) => now - t < 60 * 60 * 1000);
  if (list.length && now - list[list.length - 1] < cfg.cooldownMs) {
    const wait = Math.ceil((cfg.cooldownMs - (now - list[list.length - 1])) / 1000);
    throw new Error(`Espera ${wait} segundos antes de pedir otro código.`);
  }
  if (list.length >= cfg.maxPerHour) {
    throw new Error('Pediste demasiados códigos en la última hora. Espera un rato.');
  }
  list.push(now);
  requests.set(number, list);

  // Si había un intento pendiente sin vincular, se limpia para empezar de cero
  if (existing) await removeSub(number, null);

  const entry = makeEntry(number, notify);
  bots.set(number, entry);

  try {
    await clearAuth(number);
    await startSub(number, entry);
  } catch (err) {
    bots.delete(number);
    throw new Error('No pude iniciar la conexión. Intenta de nuevo en un momento.');
  }

  // Espera a que el socket esté listo
  const start = Date.now();
  while (Date.now() - start < 25000) {
    if (entry.status === 'waiting_pairing') break;
    if (entry.stopped) throw new Error('La conexión se cerró. Intenta de nuevo.');
    await sleep(500);
  }
  if (entry.status !== 'waiting_pairing' || !entry.sock) {
    await removeSub(number, null);
    throw new Error('WhatsApp tardó demasiado en responder. Intenta de nuevo en unos minutos.');
  }

  // Pausa variable antes de pedir el código
  await sleep(rand(2500, 4500));

  if (entry.status !== 'waiting_pairing' || !entry.sock) {
    await removeSub(number, null);
    throw new Error('La conexión cambió mientras se generaba el código. Intenta de nuevo.');
  }

  let raw;
  try {
    raw = await entry.sock.requestPairingCode(number);
  } catch (err) {
    console.error(`[SUBBOT ${number}] Error pidiendo el código:`, err && err.message);
    await removeSub(number, null);
    throw new Error('WhatsApp no aceptó la solicitud del código. Espera unos minutos e intenta de nuevo.');
  }

  // Si no se vincula a tiempo, se limpia para no dejar conexiones colgadas
  entry.linkTimer = setTimeout(() => {
    if (!entry.everConnected) {
      removeSub(number, '⌛ El código expiró. Pide uno nuevo cuando quieras.');
    }
  }, cfg.linkTimeoutMs);

  const formatted = raw.match(/.{1,4}/g).join('-');
  console.log(`🔑 [SUBBOT ${number}] código generado: ${formatted}`);
  return formatted;
}

// ---------- Al arrancar: reconecta los sub-bots guardados ----------
async function restoreSubBots() {
  if (restored) return;
  restored = true;

  const numbers = Object.keys(registry());
  if (!numbers.length) return;
  console.log(`🔁 Restaurando ${numbers.length} sub-bot(s)...`);

  for (const number of numbers) {
    // Escalonado: conectar varios a la vez es muy sospechoso
    await sleep(rand(5000, 12000));
    if (bots.has(number)) continue;

    const entry = makeEntry(number, null);
    bots.set(number, entry);
    startSub(number, entry).catch((e) => console.error(`[SUBBOT ${number}] No se pudo restaurar:`, e.message));
  }
}
// Lista para .subbots: los guardados y los que están en memoria
function listSubBots() {
  const out = new Map();
  for (const n of Object.keys(registry())) out.set(n, { number: n, status: 'saved' });
  for (const [n, e] of bots) out.set(n, { number: n, status: e.status, stopped: e.stopped });
  return [...out.values()];
}
module.exports = { requestSubCode, removeSub, restoreSubBots, hasSub, listSubBots };
