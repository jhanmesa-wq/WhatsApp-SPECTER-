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
} = require('./src/bot/connection');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Protección opcional con clave
function checkKey(req, res, next) {
  if (!config.panelKey) return next();
  const key = req.headers['x-panel-key'] || (req.body && req.body.key) || req.query.key;
  if (key !== config.panelKey) {
    return res.status(401).json({ ok: false, error: 'Clave del panel incorrecta.' });
  }
  next();
}

// Límite simple de peticiones por IP a la web de vinculación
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
app.get('/api/visual', (req, res) => {
  res.json(config.visual);
});
// Estado del bot
app.get('/api/status', (req, res) => {
  res.json({ ok: true, status: getStatus(), botName: config.botName });
});
// Imágenes temporales para el análisis de .antixxx (el link dura 90 s y no se puede adivinar)
const { getTemp } = require('./src/utils/tempserve');
app.get('/n/:token', rateLimit(60), (req, res) => {
  const item = /^[a-f0-9]{32}$/.test(req.params.token) ? getTemp(req.params.token) : null;
  if (!item) return res.status(404).end();
  res.set({ 'Content-Type': item.mime, 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
  res.send(item.buf);
});

// Pedir código de vinculación
app.post('/api/pair', rateLimit(5), checkKey, async (req, res) => {
  try {
    const number = String((req.body && req.body.number) || '');
    const code = await requestPairing(number);
    res.json({ ok: true, code });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message || 'Error generando el código.' });
  }
});

// QR de respaldo (por si prefieres escanear)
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

// Borrar sesión y empezar de cero
app.post('/api/reset', rateLimit(3), checkKey, async (req, res) => {
  try {
    await resetSession();
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.listen(config.port, () => {
  console.log(`🌐 Web de vinculación: http://localhost:${config.port}`);
});

startBot().catch((err) => console.error('Error iniciando el bot:', err));

process.on('unhandledRejection', (err) => console.error('unhandledRejection:', err));
process.on('uncaughtException', (err) => console.error('uncaughtException:', err));
