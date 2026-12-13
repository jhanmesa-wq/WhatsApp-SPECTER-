
require('dotenv').config();

const express = require('express');
const path = require('path');
const QRCode = require('qrcode');
const config = require('./src/config');
const {
  startBot,
  requestPairing,
  getStatus,
  getLastQR,
  resetSession,
  childForceCode,
} = require('./src/bot/connection');
const fleet = require('./src/bot/fleet');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Protección opcional con clave (panel del bot principal)
function checkKey(req, res, next) {
  if (!config.panelKey) return next();
  const key = req.headers['x-panel-key'] || (req.body && req.body.key) || req.query.key;
  if (key !== config.panelKey) {
    return res.status(401).json({ ok: false, error: 'Clave del panel incorrecta.' });
  }
  next();
}

// Clave opcional para crear bots desde la web (FLEET_ACCESS_KEY)
function checkFleetKey(req, res, next) {
  const need = config.fleet.accessKey;
  if (!need) return next();
  const key = req.headers['x-fleet-key'] || (req.body && req.body.key) || req.query.key;
  if (key !== need) {
    return res.status(401).json({ ok: false, error: 'Clave incorrecta.' });
  }
  next();
}

// Límite simple de peticiones por IP
const hits = new Map();
function rateLimit(maxPerMinute) {
  return (req, res, next) => {
    const ip = req.headers['x-forwarded-for'] || req.ip || 'unknown';
    const now = Date.now();
    const list = (hits.get(ip) || []).filter((t) => now - t < 60000);
    if (list.length >= maxPerMinute) {
      return res.status(429).json({ ok: false, error: 'Demasiadas peticiones. Espera un momento.' });
    }
    list.push(now);
    hits.set(ip, list);
    next();
  };
}

const fail = (res, err, fallback = 400) =>
  res.status(err.status || fallback).json({ ok: false, error: err.message || 'Error.' });

app.get('/api/visual', (req, res) => {
  res.json(config.visual);
});

// Estado del bot
app.get('/api/status', (req, res) => {
  res.json({
    ok: true,
    status: getStatus(),
    botName: config.botName,
    role: config.role,
    fleet: config.role === 'hub' ? fleet.slots() : null,
    needsKey: Boolean(config.fleet.accessKey),
  });
});

// Imágenes temporales para el análisis de .antixxx (el link dura 90 s y no se puede adivinar)
const { getTemp } = require('./src/utils/tempserve');
app.get('/n/:token', rateLimit(60), (req, res) => {
  const item = /^[a-f0-9]{32}$/.test(req.params.token) ? getTemp(req.params.token) : null;
  if (!item) return res.status(404).end();
  res.set({ 'Content-Type': item.mime, 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
  res.send(item.buf);
});

// ---------- FLOTA: crear bots desde la web ----------
app.post('/api/fleet/create', rateLimit(4), checkFleetKey, async (req, res) => {
  try {
    const r = await fleet.createBot(req.body && req.body.number);
    res.json({ ok: true, ...r, slots: fleet.slots() });
  } catch (err) {
    fail(res, err);
  }
});

app.get('/api/fleet/status', rateLimit(40), (req, res) => {
  if (config.role !== 'hub') return res.status(404).json({ ok: false, error: 'No disponible.' });
  const r = fleet.get(req.query.number);
  res.json({ ok: true, bot: r, slots: fleet.slots() });
});

app.post('/api/fleet/resend', rateLimit(4), checkFleetKey, async (req, res) => {
  try {
    await fleet.resend(req.body && req.body.number);
    res.json({ ok: true });
  } catch (err) {
    fail(res, err);
  }
});

// ---------- FLOTA: llamadas internas (hijo -> hub y hub -> hijo) ----------
const tokenOf = (req) => req.headers['x-fleet-token'] || '';

// HUB: el bot hijo entrega su código y el hub lo manda por WhatsApp
app.post('/api/internal/code', rateLimit(30), async (req, res) => {
  try {
    if (config.role !== 'hub') throw Object.assign(new Error('No disponible.'), { status: 404 });
    await fleet.handleCode(req.body && req.body.number, tokenOf(req), req.body && req.body.code);
    res.json({ ok: true });
  } catch (err) {
    fail(res, err);
  }
});

// HUB: el bot hijo avisa que ya quedó vinculado
app.post('/api/internal/linked', rateLimit(30), async (req, res) => {
  try {
    if (config.role !== 'hub') throw Object.assign(new Error('No disponible.'), { status: 404 });
    await fleet.handleLinked(req.body && req.body.number, tokenOf(req));
    res.json({ ok: true });
  } catch (err) {
    fail(res, err);
  }
});

// HIJO: el hub pide un código nuevo
app.post('/api/internal/newcode', rateLimit(10), (req, res) => {
  try {
    if (config.role !== 'child' || !config.fleet.hubToken || tokenOf(req) !== config.fleet.hubToken) {
      return res.status(403).json({ ok: false, error: 'No autorizado.' });
    }
    childForceCode();
    res.json({ ok: true });
  } catch (err) {
    fail(res, err);
  }
});

// ---------- Panel del bot principal (vincular, QR, reiniciar) ----------
app.post('/api/pair', rateLimit(5), checkKey, async (req, res) => {
  try {
    const number = String((req.body && req.body.number) || '');
    const code = await requestPairing(number);
    res.json({ ok: true, code });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message || 'Error generando el código.' });
  }
});

app.get('/api/qr', rateLimit(10), checkKey, async (req, res) => {
  try {
    const qr = getLastQR();
    if (!qr) return res.status(404).json({ ok: false, error: 'No hay QR disponible ahora.' });
    const dataUrl = await QRCode.toDataURL(qr, { margin: 1, width: 300 });
    res.json({ ok: true, qr: dataUrl });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/reset', rateLimit(3), checkKey, async (req, res) => {
  try {
    await resetSession();
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.listen(config.port, () => {
  console.log(`🌐 Web: http://localhost:${config.port} (rol: ${config.role})`);
});

fleet.startKeepAlive();
startBot().catch((err) => console.error('Error iniciando el bot:', err));

process.on('unhandledRejection', (err) => console.error('unhandledRejection:', err));
process.on('uncaughtException', (err) => console.error('uncaughtException:', err));
