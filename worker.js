require('dotenv').config();

const express = require('express');

const {
  startBot,
  requestPairing,
  getStatus
} = require('./src/bot/connection');

const db = require('./src/database/db');

const app = express();

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    role: 'specter-worker',
    status: getStatus()
  });
});

const port = Number(process.env.PORT) || 10000;

app.listen(port, '0.0.0.0', () => {
  console.log(`[WORKER] Health server escuchando en ${port}`);
});

const sleep = ms =>
  new Promise(resolve => setTimeout(resolve, ms));

async function notifyParent(event, extra = {}) {
  const url = process.env.PARENT_CALLBACK_URL;
  const secret = process.env.PARENT_CALLBACK_SECRET;

  if (!url || !secret) {
    throw new Error(
      'Falta la configuración de comunicación con el servicio principal.'
    );
  }

  const payload = {
    slot: Number(process.env.SUBBOT_SLOT),
    number: String(process.env.SUBBOT_NUMBER || ''),
    jobId: String(process.env.SUBBOT_JOB_ID || ''),
    event,
    ...extra
  };

  let lastError;

  for (let attempt = 0; attempt < 8; attempt++) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${secret}`
        },
        body: JSON.stringify(payload)
      });

      const result = await response.json().catch(() => ({}));

      if (response.ok && result.ok) {
        return result;
      }

      lastError = new Error(
        result.error ||
        `Servicio principal respondió ${response.status}`
      );

    } catch (error) {
      lastError = error;
    }

    await sleep(Math.min(1500 * (attempt + 1), 10000));
  }

  throw lastError ||
    new Error('No se pudo notificar al servicio principal.');
}

async function waitForStatus(wanted, timeoutMs) {
  const start = Date.now();

  while (Date.now() - start < timeoutMs) {
    const status = getStatus();

    if (status === wanted) return true;

    if (status === 'connected' && wanted === 'waiting_pairing') {
      return false;
    }

    await sleep(500);
  }

  return false;
}

async function main() {
  if (process.env.SPECTER_ROLE !== 'worker') {
    throw new Error(
      'worker.js solo debe ejecutarse con SPECTER_ROLE=worker.'
    );
  }

  if (
    !process.env.SUBBOT_NUMBER ||
    !process.env.SUBBOT_SLOT ||
    !process.env.SUBBOT_JOB_ID
  ) {
    throw new Error(
      'Faltan datos del servicio de sub-bot.'
    );
  }

  await db.init();

  await startBot();

  const ready = await waitForStatus(
    'waiting_pairing',
    120000
  );

  if (!ready) {
    throw new Error(
      'El servicio no llegó al estado de vinculación dentro del tiempo esperado.'
    );
  }

  const code = await requestPairing(
    process.env.SUBBOT_NUMBER
  );

  await notifyParent('code', { code });

  console.log(
    `[WORKER ${process.env.SUBBOT_SLOT}] Código enviado al servicio principal para entrega por WhatsApp.`
  );

  while (true) {
    if (getStatus() === 'connected') {
      await notifyParent('connected');

      console.log(
        `[WORKER ${process.env.SUBBOT_SLOT}] WhatsApp vinculado correctamente.`
      );

      return;
    }

    await sleep(1500);
  }
}

main().catch(async error => {
  console.error('[WORKER] Error:', error.message);

  try {
    await notifyParent('error', {
      error: error.message
    });
  } catch (callbackError) {
    console.error(
      '[WORKER] No se pudo avisar al principal:',
      callbackError.message
    );
  }

  process.exitCode = 1;
});
