// Flota de bots principales (hasta 10).
//  - HUB   (este servicio, BOT_ROLE=hub): crea los servicios en Render y manda los códigos por WhatsApp.
//  - CHILD (cada servicio creado, BOT_ROLE=child): pide su código y se lo entrega al hub.
const crypto = require('crypto');
const config = require('../config');
const db = require('../database/db');

const clean = (n) => String(n || '').replace(/\D/g, '');

function store() {
  return db.get('fleet', {});
}

function getMain() {
  try {
    const s = require('./connection').getSocket();
    return s && s.user ? s : null;
  } catch {
    return null;
  }
}

function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

function view(r) {
  return {
    number: r.number,
    status: r.status, // deploying | code_sent | linked
    createdAt: r.createdAt,
    codeSentAt: r.codeSentAt || null,
    linkedAt: r.linkedAt || null,
    codes: r.codes || 0,
  };
}

function slots() {
  return { used: Object.keys(store()).length, max: config.fleet.max };
}

function checkToken(number, token) {
  const r = store()[clean(number)];
  if (!r || !token) throw httpError(403, 'No autorizado.');
  const a = Buffer.from(String(token));
  const b = Buffer.from(String(r.token));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw httpError(403, 'No autorizado.');
  return r;
}

// ---------- Render ----------
async function renderApi(method, path, body) {
  const res = await fetch(`https://api.render.com/v1${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${config.fleet.renderApiKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30000),
  });
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {}
  if (!res.ok) {
    const msg = (data && (data.message || data.error)) || text.slice(0, 200);
    throw new Error(`Render ${res.status}: ${msg}`);
  }
  return data;
}

// Variables que se copian del hub a cada bot nuevo
const PASS = [
  'BOT_NAME', 'GROUP_ID', 'CHANNEL_URL', 'GROUP_URL', 'MENU_BUTTONS', 'MENU_DROPDOWN',
  'GEMINI_API_KEY', 'AI_MODEL', 'AI_GROUP_MODE', 'GREETING_AUDIO_URL', 'YT_API_KEY',
  'YTDL_API_URL', 'YTDL_API_KEY', 'MENU_VIDEO_URL', 'STICKER_PACK', 'STICKER_AUTHOR',
  'SUBBOTS', 'SUBBOTS_MAX', 'NSFW_MIN',
];

function childEnv(number, token) {
  const f = config.fleet;
  const env = {
    BOT_ROLE: 'child',
    HUB_URL: f.hubUrl,
    HUB_TOKEN: token,
    PAIR_NUMBER: number,
    OWNER_NUMBER: number,
    MONGO_URI: config.mongo.uri,
    MONGO_DB: `${config.mongo.dbName || 'bot'}_${number}`,
  };
  for (const k of PASS) if (process.env[k]) env[k] = process.env[k];
  return Object.entries(env)
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([key, value]) => ({ key, value: String(value) }));
}

// ---------- HUB: crear un bot ----------
async function createBot(rawNumber) {
  const f = config.fleet;
  if (config.role !== 'hub') throw httpError(403, 'Este servicio es un bot secundario y no puede crear más bots.');
  if (!f.renderApiKey || !f.ownerId || !f.repo) {
    throw httpError(500, 'Falta configurar RENDER_API_KEY, RENDER_OWNER_ID y RENDER_REPO en el bot principal.');
  }
  if (!config.mongo.uri) throw httpError(500, 'Hace falta MONGO_URI para que cada bot guarde su sesión.');
  if (!f.hubUrl) throw httpError(500, 'Falta HUB_URL (la dirección pública de este servicio).');

  const number = clean(rawNumber);
  if (!/^\d{8,15}$/.test(number)) throw httpError(400, 'Número inválido. Usa código de país y solo dígitos.');

  const main = getMain();
  if (!main) throw httpError(503, 'El bot principal no está conectado ahora mismo, así que no puedo enviarte el código. Intenta en unos minutos.');

  const all = store();
  if (all[number]) return { existing: true, ...view(all[number]) };
  if (Object.keys(all).length >= f.max) throw httpError(409, `Se alcanzó el límite de ${f.max} bots.`);

  // Se reserva el cupo antes de cualquier espera (evita pasarse del límite si piden varios a la vez)
  const token = crypto.randomBytes(24).toString('hex');
  const rec = {
    number,
    jid: `${number}@s.whatsapp.net`,
    token,
    serviceId: null,
    url: null,
    status: 'deploying',
    createdAt: Date.now(),
    codes: 0,
  };
  all[number] = rec;
  db.save('fleet');

  try {
    // Comprueba que el número tenga WhatsApp
    try {
      const r = await main.onWhatsApp(number);
      if (r && r[0]) {
        if (!r[0].exists) throw httpError(400, 'Ese número no tiene WhatsApp. Revisa el código de país.');
        rec.jid = r[0].jid || rec.jid;
      }
    } catch (e) {
      if (e.status) throw e;
    }

    const data = await renderApi('POST', '/services', {
      type: 'web_service',
      name: `bot-${number}`,
      ownerId: f.ownerId,
      repo: f.repo,
      branch: f.branch,
      autoDeploy: 'yes',
      envVars: childEnv(number, token),
      serviceDetails: {
        runtime: 'node',
        plan: f.plan,
        region: f.region,
        healthCheckPath: '/api/status',
        envSpecificDetails: { buildCommand: 'npm install', startCommand: 'node index.js' },
      },
    });

    const svc = (data && data.service) || data || {};
    rec.serviceId = svc.id || null;
    rec.url = (svc.serviceDetails && svc.serviceDetails.url) || null;
    db.save('fleet');
  } catch (err) {
    delete store()[number];
    db.save('fleet');
    if (err.status) throw err;
    console.error('[FLOTA] Error creando el servicio:', err.message);
    throw httpError(502, 'No pude crear el servicio en Render. ' + err.message);
  }

  main
    .sendMessage(rec.jid, {
      text:
        '🤖 *Estamos creando tu bot*\n\nCuando esté listo te mandaré por aquí el *código de vinculación*. ' +
        'Puede tardar unos minutos; no hace falta que dejes abierta la página.',
    })
    .catch(() => {});

  console.log(`🆕 [FLOTA] Bot creado para +${number} (servicio ${rec.serviceId})`);
  return { existing: false, ...view(rec) };
}

// ---------- HUB: recibe el código del bot hijo y lo manda por WhatsApp ----------
async function handleCode(number, token, code) {
  const r = checkToken(number, token);
  if (!/^[A-Z0-9-]{8,12}$/i.test(String(code || ''))) throw httpError(400, 'Código inválido.');

  const main = getMain();
  if (!main) throw httpError(503, 'El bot principal no está conectado.');

  await main.sendMessage(r.jid, {
    text:
      `🔑 *CÓDIGO DE VINCULACIÓN*\n\n📱 Número: +${r.number}\n\n` +
      '1. Abre WhatsApp en ese teléfono\n2. Ve a *Dispositivos vinculados*\n3. Pulsa *Vincular un dispositivo*\n' +
      '4. Elige *Vincular con el número de teléfono*\n5. Escribe el código de abajo\n\n' +
      '⌛ Vence en pocos minutos.',
  });
  await main.sendMessage(r.jid, { text: String(code) });

  r.status = r.status === 'linked' ? 'linked' : 'code_sent';
  r.codeSentAt = Date.now();
  r.codes = (r.codes || 0) + 1;
  db.save('fleet');
  console.log(`📨 [FLOTA] Código enviado a +${r.number}`);
}

async function handleLinked(number, token) {
  const r = checkToken(number, token);
  if (r.status === 'linked') return;
  r.status = 'linked';
  r.linkedAt = Date.now();
  db.save('fleet');

  const main = getMain();
  if (main) {
    main
      .sendMessage(r.jid, { text: '✅ *Tu bot ya está conectado.*\n\nEscribe *.menu* desde cualquier chat para ver los comandos.' })
      .catch(() => {});
  }
}

// ---------- HUB: pedirle un código nuevo al bot hijo ----------
async function resend(rawNumber) {
  const r = store()[clean(rawNumber)];
  if (!r) throw httpError(404, 'No hay ningún bot creado con ese número.');
  if (r.status === 'linked') throw httpError(409, 'Ese bot ya está vinculado.');
  if (!r.url) throw httpError(409, 'Tu bot todavía se está creando. Espera un poco.');

  const wait = 45 * 1000 - (Date.now() - (r.lastResend || 0));
  if (wait > 0) throw httpError(429, `Espera ${Math.ceil(wait / 1000)} segundos antes de pedir otro código.`);
  r.lastResend = Date.now();

  let res;
  try {
    res = await fetch(`${r.url}/api/internal/newcode`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-fleet-token': r.token },
      body: JSON.stringify({ number: r.number }),
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw httpError(502, 'Tu bot todavía está arrancando. Intenta de nuevo en un minuto.');
  }
  if (!res.ok) throw httpError(502, 'Tu bot todavía no está listo. Intenta de nuevo en un minuto.');
}

// ---------- HUB: borrar un bot ----------
async function removeBot(rawNumber) {
  const number = clean(rawNumber);
  const all = store();
  const r = all[number];
  if (!r) throw httpError(404, 'No existe un bot con ese número.');

  if (r.serviceId) {
    try {
      await renderApi('DELETE', `/services/${r.serviceId}`);
    } catch (err) {
      if (!/404/.test(err.message)) throw httpError(502, err.message);
    }
  }
  delete all[number];
  db.save('fleet');
}

function list() {
  return Object.values(store()).map(view);
}

function get(rawNumber) {
  const r = store()[clean(rawNumber)];
  return r ? view(r) : null;
}

// Render duerme los servicios gratis sin visitas web: el hub los visita cada 8 min
function startKeepAlive() {
  if (config.role !== 'hub') return;
  const t = setInterval(() => {
    for (const r of Object.values(store())) {
      if (r.url) fetch(`${r.url}/api/status`, { signal: AbortSignal.timeout(20000) }).catch(() => {});
    }
  }, 8 * 60 * 1000);
  if (t.unref) t.unref();
}

// ---------- CHILD: hablar con el hub ----------
async function postHub(path, payload, tries = 30, gapMs = 3000) {
  const f = config.fleet;
  if (!f.hubUrl || !f.hubToken) throw new Error('Falta HUB_URL o HUB_TOKEN.');
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(`${f.hubUrl}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-fleet-token': f.hubToken },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(20000),
      });
      if (res.ok) return true;
      if (res.status === 403 || res.status === 400) throw new Error(`El hub rechazó la solicitud (${res.status}).`);
      lastErr = new Error(`El hub respondió ${res.status}`);
    } catch (e) {
      if (/rechazó/.test(e.message)) throw e;
      lastErr = e;
    }
    await new Promise((r) => setTimeout(r, gapMs));
  }
  throw lastErr || new Error('No pude contactar al hub.');
}

const reportCode = (code) => postHub('/api/internal/code', { number: config.pairNumber, code });
const reportLinked = () => postHub('/api/internal/linked', { number: config.pairNumber }, 10, 3000);

module.exports = {
  createBot, handleCode, handleLinked, resend, removeBot, list, get, slots, checkToken,
  startKeepAlive, reportCode, reportLinked,
};
