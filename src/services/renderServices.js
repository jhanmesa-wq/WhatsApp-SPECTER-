const crypto = require('crypto');
const db = require('../database/db');

const API = 'https://api.render.com/v1';
const MAX_SLOTS = 10;

const ENV_ALLOWLIST = [
  'BOT_NAME', 'OWNER_NUMBER', 'OWNER_NAME', 'OWNER_LID',
  'BOT_TIMEZONE', 'GROUP_ID', 'CHANNEL_JID', 'CHANNEL_URL',
  'GROUP_URL', 'MENU_BUTTONS', 'MONGO_URI', 'GEMINI_API_KEY',
  'AI_MODEL', 'AI_GROUP_MODE', 'OPENAI_API_KEY', 'OPENAI_MODEL',
  'OPENAI_IMAGE_MODEL', 'MEDIA_API_KEY', 'MEDIA_API_URL',
  'GREETING_AUDIO_URL', 'YT_API_KEY', 'YTDL_API_URL',
  'YTDL_API_KEY', 'MENU_VIDEO_URL', 'PANEL_PUBLIC_URL',
  'STICKER_PACK', 'STICKER_AUTHOR', 'NSFW_MIN', 'NSFW_DEBUG',
  'MENU_DROPDOWN', 'CODE_PRIVATE', 'PREFIX'
];

function settings() {
  const required = [
    'RENDER_API_KEY',
    'RENDER_OWNER_ID',
    'RENDER_REPO_URL',
    'PARENT_PUBLIC_URL',
    'PARENT_CALLBACK_SECRET',
    'MONGO_URI',
    'MONGO_DB'
  ];

  const missing = required.filter(
    key => !String(process.env[key] || '').trim()
  );

  if (missing.length) {
    throw new Error(
      `Faltan variables de Render: ${missing.join(', ')}`
    );
  }

  return {
    apiKey: process.env.RENDER_API_KEY,
    ownerId: process.env.RENDER_OWNER_ID,
    repo: process.env.RENDER_REPO_URL,
    branch: process.env.RENDER_BRANCH || 'main',
    parentUrl: process.env.PARENT_PUBLIC_URL.replace(/\/$/, ''),
    callbackSecret: process.env.PARENT_CALLBACK_SECRET,
    region: process.env.RENDER_REGION || 'oregon',
    plan: process.env.RENDER_PLAN || 'starter'
  };
}

function registry() {
  return db.get('render_subbots', { slots: {} });
}

function safeSlot(value) {
  const slot = Number(value);

  if (!Number.isInteger(slot) || slot < 1 || slot > MAX_SLOTS) {
    throw new Error('Selecciona un espacio del 1 al 10.');
  }

  return slot;
}

function safeNumber(value) {
  const number = String(value || '').replace(/\D/g, '');

  if (!/^\d{8,15}$/.test(number)) {
    throw new Error(
      'Número inválido. Incluye el código de país y usa solo dígitos.'
    );
  }

  return number;
}

function envVarsForWorker(slot, number, jobId, cfg) {
  const envVars = ENV_ALLOWLIST
    .filter(key =>
      process.env[key] !== undefined &&
      process.env[key] !== ''
    )
    .map(key => ({
      key,
      value: String(process.env[key])
    }));

  const extra = {
    MONGO_DB: `${process.env.MONGO_DB || 'specter'}_subbot_${slot}_${jobId.slice(0, 8)}`,
    SPECTER_ROLE: 'worker',
    SUBBOT_SLOT: String(slot),
    SUBBOT_NUMBER: number,
    SUBBOT_JOB_ID: jobId,
    PARENT_CALLBACK_URL: `${cfg.parentUrl}/api/internal/worker-event`,
    PARENT_CALLBACK_SECRET: cfg.callbackSecret,
    BOT_INSTANCE_ID: `subbot-${slot}`,
    SUBBOTS: 'false',
    PORT: '10000'
  };

  for (const [key, value] of Object.entries(extra)) {
    envVars.push({ key, value });
  }

  return envVars;
}

async function renderRequest(path, options = {}) {
  const cfg = settings();

  const response = await fetch(`${API}${path}`, {
    ...options,
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${cfg.apiKey}`,
      ...(options.headers || {})
    }
  });

  const raw = await response.text();

  let data = {};

  try {
    data = raw ? JSON.parse(raw) : {};
  } catch {
    data = { message: raw };
  }

  if (!response.ok) {
    const detail =
      data.message ||
      data.error ||
      data.errors?.[0]?.message ||
      `HTTP ${response.status}`;

    throw new Error(`Render rechazó la operación: ${detail}`);
  }

  return data;
}

async function createWorker(slotValue, numberValue) {
  await db.init();

  const slot = safeSlot(slotValue);
  const number = safeNumber(numberValue);
  const cfg = settings();

  const data = registry();
  const current = data.slots[String(slot)];

  if (
    current &&
    !['failed', 'deleted'].includes(current.status)
  ) {
    throw new Error(
      `El espacio ${slot} ya está ocupado. Libéralo antes de crear otro servicio.`
    );
  }

  if (
    current &&
    current.serviceId &&
    current.status === 'failed'
  ) {
    try {
      await renderRequest(
        `/services/${encodeURIComponent(current.serviceId)}`,
        { method: 'DELETE' }
      );
    } catch {}
  }

  const jobId = crypto.randomUUID();

  const serviceName =
    `specter-subbot-${slot}-${number.slice(-4)}-${jobId.slice(0, 5)}`
      .toLowerCase();

  const payload = {
    type: 'web_service',
    name: serviceName,
    ownerId: cfg.ownerId,
    repo: cfg.repo,
    branch: cfg.branch,
    autoDeployTrigger: 'commit',
    envVars: envVarsForWorker(slot, number, jobId, cfg),

    serviceDetails: {
      runtime: 'node',
      envSpecificDetails: {
        buildCommand: 'npm install',
        startCommand: 'node worker.js'
      },
      plan: cfg.plan,
      region: cfg.region,
      healthCheckPath: '/health'
    }
  };

  data.slots[String(slot)] = {
    slot,
    number,
    jobId,
    serviceName,
    serviceId: null,
    status: 'creating',
    createdAt: new Date().toISOString(),
    codeDelivered: false,
    connectedAt: null,
    error: null
  };

  db.set('render_subbots', data);

  try {
    const result = await renderRequest('/services', {
      method: 'POST',
      body: JSON.stringify(payload)
    });

    const service = result.service || result;

    data.slots[String(slot)] = {
      ...data.slots[String(slot)],
      serviceId: service.id || null,
      dashboardUrl: service.dashboardUrl || null,
      serviceUrl: service.serviceDetails?.url || null,
      status: 'deploying'
    };

    db.set('render_subbots', data);

    return publicSlot(data.slots[String(slot)]);

  } catch (error) {
    data.slots[String(slot)] = {
      ...data.slots[String(slot)],
      status: 'failed',
      error: error.message
    };

    db.set('render_subbots', data);

    throw error;
  }
}

function publicSlot(item) {
  if (!item) return null;

  const {
    slot,
    number,
    status,
    createdAt,
    connectedAt,
    error,
    dashboardUrl,
    serviceName
  } = item;

  return {
    slot,
    number: `+${number}`,
    status,
    createdAt,
    connectedAt,
    error,
    dashboardUrl,
    serviceName
  };
}

function listWorkers() {
  const data = registry();

  return Array.from({ length: MAX_SLOTS }, (_, index) => {
    const slot = data.slots[String(index + 1)];

    return slot
      ? publicSlot(slot)
      : { slot: index + 1, status: 'empty' };
  });
}

function sameSecret(a, b) {
  const aa = Buffer.from(String(a || ''));
  const bb = Buffer.from(String(b || ''));

  return (
    aa.length === bb.length &&
    crypto.timingSafeEqual(aa, bb)
  );
}

function verifyCallbackSecret(candidate) {
  const expected = process.env.PARENT_CALLBACK_SECRET || '';

  return Boolean(expected) && sameSecret(candidate, expected);
}

async function recordWorkerEvent(body) {
  await db.init();

  const slot = safeSlot(body.slot);
  const data = registry();
  const item = data.slots[String(slot)];

  if (
    !item ||
    item.jobId !== body.jobId ||
    item.number !== String(body.number || '')
  ) {
    throw new Error(
      'Evento de un servicio que no coincide con el registro.'
    );
  }

  if (body.event === 'code') {
    if (item.codeDelivered) {
      return {
        duplicate: true,
        item: publicSlot(item)
      };
    }

    if (!/^\d{4}-?\d{4}$/.test(String(body.code || ''))) {
      throw new Error('Código de vinculación no válido.');
    }

    item.pendingCode = String(body.code);
    item.status = 'waiting_pairing';

  } else if (body.event === 'connected') {
    item.status = 'connected';
    item.connectedAt = new Date().toISOString();
    item.pendingCode = null;

  } else if (body.event === 'error') {
    item.status = 'failed';
    item.error = String(
      body.error || 'Error en el servicio de sub-bot'
    ).slice(0, 500);

  } else {
    throw new Error('Tipo de evento no reconocido.');
  }

  db.set('render_subbots', data);

  return {
    item: publicSlot(item),
    code: item.pendingCode || null
  };
}

async function markCodeDelivered(slotValue, jobId) {
  await db.init();

  const data = registry();
  const item = data.slots[String(safeSlot(slotValue))];

  if (!item || item.jobId !== jobId) return;

  item.codeDelivered = true;
  item.pendingCode = null;

  db.set('render_subbots', data);
}

module.exports = {
  createWorker,
  listWorkers,
  verifyCallbackSecret,
  recordWorkerEvent,
  markCodeDelivered
};
