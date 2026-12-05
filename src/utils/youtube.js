const crypto = require('crypto');
const config = require('../config');

const BASE_URL = 'https://p.savenow.to';
const REFERER = 'https://en.loader.to/';

const FORMATS = [
  'mp3', 'm4a', 'webm', 'aac', 'flac', 'opus', 'ogg', 'wav',
  '144', '240', '360', '480', '720', '1080', '1440', '4k',
];

const HEADERS = {
  accept: '*/*',
  'accept-language': 'es-PE,es;q=0.9,en-US;q=0.8,en;q=0.7',
  'cache-control': 'no-cache',
  pragma: 'no-cache',
  referer: REFERER,
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function request(url) {
  const response = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(30000) });
  const text = await response.text();

  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`Respuesta no válida del servicio (HTTP ${response.status}).`);
  }
  if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
  return data;
}

// Saca el ID de 11 caracteres de cualquier link de YouTube
function extractVideoId(input = '') {
  const m = String(input).match(
    /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:[^\s]*&)?v=|shorts\/|embed\/|live\/)|music\.youtube\.com\/watch\?(?:[^\s]*&)?v=)([\w-]{11})/i
  );
  return m ? m[1] : null;
}

function createResult(initial, data, format) {
  return {
    title: (initial.info && initial.info.title) || 'YouTube',
    thumbnail: (initial.info && initial.info.image) || null,
    format,
    filename: data.filename || null,
    url: data.download_url || data.url || initial.download_url || initial.url,
  };
}

async function pollDownload(initial, format) {
  for (let attempt = 1; attempt <= 60; attempt++) {
    const params = new URLSearchParams({ id: initial.id, _: Date.now().toString() });
    const data = await request(`${BASE_URL}/api/progress?${params}`);

    if (data.download_url || data.url) return createResult(initial, data, format);
    if (data.error || /fail|error|gagal/i.test(data.text || '')) {
      throw new Error(data.text || data.error || 'El proceso de descarga falló.');
    }
    await sleep(1500);
  }
  throw new Error('La descarga tardó demasiado. Intenta de nuevo.');
}

// Solo recibe un ID de video (no un link libre): el link se arma aquí
async function getDownload(videoId, format = '360') {
  if (!/^[\w-]{11}$/.test(videoId)) throw new Error('ID de video no válido.');

  format = String(format).toLowerCase();
  if (!FORMATS.includes(format)) throw new Error(`Formato no soportado. Opciones: ${FORMATS.join(', ')}`);

  const params = new URLSearchParams({
    format,
    url: `https://www.youtube.com/watch?v=${videoId}`,
    apikey: config.youtube.apiKey,
    add_info: '1',
  });

  const data = await request(`${BASE_URL}/api/v2/download?${params}`);
  if (!data.success) throw new Error(data.error || 'No se pudo iniciar la descarga.');

  if (data.url || data.download_url) return createResult(data, data, format);
  if (!data.id) throw new Error('El servicio no devolvió el ID del proceso.');

  return pollDownload(data, format);
}

// ---------- Botones de un solo uso ----------
const tokens = new Map();

function prune() {
  const now = Date.now();
  for (const [t, e] of tokens) if (now > e.exp) tokens.delete(t);
}

function createToken(data) {
  prune();
  const token = crypto.randomBytes(4).toString('hex');
  tokens.set(token, { ...data, used: false, exp: Date.now() + config.youtube.tokenTtlMs });
  return token;
}

// Devuelve { entry } si se puede usar (y lo marca usado), o { error }
function takeToken(token, number) {
  prune();
  const e = tokens.get(token);
  if (!e) return { error: 'expired' };
  if (e.number !== number) return { error: 'owner' };
  if (e.used) return { error: 'used' };
  e.used = true;
  return { entry: e };
}

// Si la descarga falla, se devuelve el uso para poder reintentar
function releaseToken(token) {
  const e = tokens.get(token);
  if (e) e.used = false;
}

module.exports = { FORMATS, extractVideoId, getDownload, createToken, takeToken, releaseToken };
