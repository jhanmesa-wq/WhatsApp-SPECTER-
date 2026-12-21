
require('dotenv').config();

const express = require('express');
const path = require('path');
const QRCode = require('qrcode');
const config = require('./src/config');
const db = require('./src/database/db');

const {
  startBot,
  getStatus,
  getLastQR,
  resetSession,
  getSocket
} = require('./src/bot/connection');

const {
  createWorker,
  listWorkers,
  verifyCallbackSecret,
  recordWorkerEvent,
  markCodeDelivered
} = require('./src/services/renderServices');

const app = express();

app.use(express.json({ limit: '32kb' }));
app.use(express.static(path.join(__dirname, 'public')));

function checkKey(req, res, next) {
  if (!config.panelKey) {
    return res.status(503).json({
      ok: false,
      error: 'El panel no está protegido. Configura PANEL_KEY en Render.'
    });
  }

  const key =
    req.headers['x-panel-key'] ||
    (req.body && req.body.key) ||
    req.query.key;

  if (key !== config.panelKey) {
    return res.status(401).json({
      ok: false,
      error: 'Clave del panel incorrecta.'
    });
  }

  next();
}

const hits = new Map();

function rateLimit(maxPerMinute) {
  return (req, res, next) => {
    const ip = String(
      req.headers['x-forwarded-for'] ||
      req.ip ||
      'unknown'
    ).split(',')[0].trim();

    const now = Date.now();

    const list = (hits.get(ip) || [])
      .filter(t => now - t < 60000);

    if (list.length >= maxPerMinute) {
      return res.status(429).json({
        ok: false,
        error: 'Demasiadas peticiones. Espera un momento.'
      });
    }

    list.push(now);
    hits.set(ip, list);

    next();
  };
}

app.get('/api/visual', (_req, res) => {
  res.json(config.visual);
});

app.get('/api/status', (_req, res) => {
  res.json({
    ok: true,
    status: getStatus(),
    botName: config.botName
  });
});

app.get('/api/subbots', checkKey, async (_req, res) => {
  try {
    await db.init();

    res.json({
      ok: true,
      slots: listWorkers()
    });

  } catch (error) {
    res.status(500).json({
      ok: false,
      error: error.message
    });
  }
});

// Crear un servicio independiente.
app.post(
  '/api/pair',
  rateLimit(3),
  checkKey,
  async (req, res) => {
    try {
      const result = await createWorker(
        req.body && req.body.slot,
        req.body && req.body.number
      );

      res.status(202).json({
        ok: true,
        ...result,
        message:
          'Servicio creado. El código se enviará por WhatsApp cuando termine el despliegue.'
      });

    } catch (error) {
      res.status(400).json({
        ok: false,
        error: error.message ||
          'No se pudo crear el servicio.'
      });
    }
  }
);

// Comunicación privada entre cada worker y el principal.
app.post(
  '/api/internal/worker-event',
  rateLimit(60),
  async (req, res) => {
    try {
      const auth = String(
        req.headers.authorization || ''
      ).replace(/^Bearer\s+/i, '');

      if (!verifyCallbackSecret(auth)) {
        return res.status(401).json({
          ok: false,
          error: 'No autorizado.'
        });
      }

      const result = await recordWorkerEvent(
        req.body || {}
      );

      if (
        req.body.event === 'code' &&
        !result.duplicate &&
        result.code
      ) {
        const socket = getSocket();

        if (!socket || getStatus() !== 'connected') {
          return res.status(503).json({
            ok: false,
            error:
              'El bot principal todavía no está conectado para entregar el código.'
          });
        }

        const number = String(req.body.number);
        const jid = `${number}@s.whatsapp.net`;

        await socket.sendMessage(jid, {
          text:
            `🔐 *SPECTER — CÓDIGO DE VINCULACIÓN*\n\n` +
            `Tu servicio independiente ya está listo.\n\n` +
            `En WhatsApp abre *Dispositivos vinculados* → ` +
            `*Vincular un dispositivo* → ` +
            `*Vincular con número de teléfono* y escribe este código:\n\n` +
            `*${result.code}*\n\n` +
            `No compartas este código con nadie.`
        });

        await markCodeDelivered(
          req.body.slot,
          req.body.jobId
        );
      }

      res.json({
        ok: true,
        status: result.item.status
      });

    } catch (error) {
      res.status(400).json({
        ok: false,
        error: error.message ||
          'No se pudo procesar el evento.'
      });
    }
  }
);

// QR del bot principal.
app.get(
  '/api/qr',
  rateLimit(10),
  checkKey,
  async (_req, res) => {
    try {
      const qr = getLastQR();

      if (!qr) {
        return res.status(404).json({
          ok: false,
          error: 'No hay QR disponible ahora.'
        });
      }

      const dataUrl = await QRCode.toDataURL(qr, {
        margin: 1,
        width: 300
      });

      res.json({
        ok: true,
        qr: dataUrl
      });

    } catch (error) {
      res.status(500).json({
        ok: false,
        error: error.message
      });
    }
  }
);

// Reiniciar la sesión principal.
app.post(
  '/api/reset',
  rateLimit(3),
  checkKey,
  async (_req, res) => {
    try {
      await resetSession();

      res.json({ ok: true });

    } catch (error) {
      res.status(500).json({
        ok: false,
        error: error.message
      });
    }
  }
);

app.listen(config.port, '0.0.0.0', () => {
  console.log(
    `🌐 Panel SPECTER escuchando en el puerto ${config.port}`
  );
});

startBot().catch(error => {
  console.error(
    'Error iniciando el bot principal:',
    error
  );
});

process.on('unhandledRejection', error => {
  console.error('unhandledRejection:', error);
});

process.on('uncaughtException', error => {
  console.error('uncaughtException:', error);
});
