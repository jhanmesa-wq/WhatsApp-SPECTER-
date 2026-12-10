const crypto = require('crypto');

const SOURCE = 'https://vidssave.com/';
const API_ORIGIN = 'https://api.vidssave.com';
const API_PREFIX = '/api/contentsite_api';
const STREAM_PREFIX = '/sse/contentsite_api';
const AUTH_CODE = '4c9b7d21';
const STREAM_AUTH = '20250901majwlqo';
const HOST_DOMAIN = 'api-ak.vidssave.com';
const AGENT_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';
const CIPHER_KEYS = ['4c9b7d2e'.repeat(3) + '4c9b7d21', 'rz18efAXUbdiaO7k'];

// Cabeceras que hay que mandar al descargar el archivo final
const DOWNLOAD_HEADERS = { Referer: SOURCE, Origin: 'https://vidssave.com' };

const AUDIO_PREF = ['mp3', 'm4a', 'aac', 'opus', 'ogg', 'wav', 'flac'];

// Las respuestas pueden venir en JSON o cifradas (AES): se prueba con cada clave
function unpackData(rawData) {
  if (rawData && typeof rawData === 'object') return rawData;
  if (typeof rawData !== 'string') return rawData;

  const trimmed = rawData.trim();
  if (!trimmed) return rawData;

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      return JSON.parse(trimmed);
    } catch {}
  }

  for (const secret of CIPHER_KEYS) {
    try {
      const key = Buffer.from(secret, 'utf8');
      const iv = Buffer.from(secret.slice(0, 16), 'utf8');
      const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
      decipher.setAutoPadding(false);

      const buf = Buffer.concat([decipher.update(Buffer.from(trimmed, 'base64')), decipher.final()]);
      const text = buf.toString('utf8').replace(/\0+$/, '').trim();
      const first = text.search(/[\{\[]/);
      const clean = first >= 0 ? text.slice(first) : text;

      if (clean.startsWith('{') || clean.startsWith('[')) return JSON.parse(clean);
    } catch {
      // esta clave no sirve, se prueba la siguiente
    }
  }

  return rawData;
}

async function formPost(route, fields) {
  const res = await fetch(`${API_ORIGIN}${API_PREFIX}${route}`, {
    method: 'POST',
    headers: {
      'User-Agent': AGENT_UA,
      Origin: 'https://vidssave.com',
      Referer: SOURCE,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams(fields).toString(),
    signal: AbortSignal.timeout(30000),
  });

  if (!res.ok) throw new Error(`HTTP ${res.status} en ${route}`);

  const raw = await res.text();
  try {
    return JSON.parse(raw);
  } catch {
    return unpackData(raw);
  }
}

// Datos del video y lista de formatos disponibles
async function inspect(mediaUrl) {
  const body = await formPost('/media/parse', {
    hostname: 'vidssave.com',
    auth: AUTH_CODE,
    domain: HOST_DOMAIN,
    origin: 'source',
    link: mediaUrl,
  });

  const decoded = unpackData((body && body.data) ?? body);

  if (body && typeof body === 'object' && body.status !== undefined && body.status !== 1 && !(decoded && decoded.resources)) {
    throw new Error(body.msg || body.status_code || 'no pudo leer el video');
  }

  const rawList = Array.isArray(decoded && decoded.resources)
    ? decoded.resources
    : Array.isArray(decoded && decoded.formats)
      ? decoded.formats
      : [];

  const resources = rawList.map((item, idx) => {
    const fmt = item.format || item.ext || '';
    const type =
      item.type ||
      (['mp3', 'm4a', 'wav', 'aac', 'ogg', 'opus', 'flac'].includes(String(fmt).toLowerCase()) ? 'audio' : 'video');
    return {
      resource_id: item.resource_id ?? item.id ?? idx + 1,
      quality: item.quality || item.label || item.resolution || '',
      format: fmt,
      type,
      size: item.size || 0,
      download_url: item.download_url || item.url || null,
      resource_content: item.resource_content || item.request || null,
    };
  });

  return { title: (decoded && decoded.title) || '', resources };
}

// Algunos formatos se entregan por un canal de eventos (SSE): se lee hasta encontrar el link
async function readSseLink(taskId) {
  const u = new URL(`${API_ORIGIN}${STREAM_PREFIX}/media/download_query`);
  u.search = new URLSearchParams({
    auth: STREAM_AUTH,
    domain: HOST_DOMAIN,
    task_id: taskId,
    download_domain: 'vidssave.com',
    origin: 'content_site',
  }).toString();

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 45000);

  try {
    const res = await fetch(u, {
      headers: { 'User-Agent': AGENT_UA, Accept: 'text/event-stream', Referer: SOURCE },
      signal: ctrl.signal,
    });
    if (!res.ok) return null;

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop();

      for (const raw of lines) {
        const line = raw.trim();
        if (!line.startsWith('data:')) continue;
        try {
          const parsed = JSON.parse(line.slice(5).trim());
          const link = (parsed && (parsed.download_link || parsed.url)) || (parsed && parsed.data && parsed.data.download_link);
          if (link) {
            reader.cancel().catch(() => {});
            return link;
          }
        } catch {
          // línea que no es JSON
        }
      }
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// Link final de descarga de un formato
async function resolveLink(resource) {
  if (resource.download_url) return resource.download_url;
  if (!resource.resource_content) return null;

  let res;
  try {
    res = await formPost('/media/download', {
      hostname: 'vidssave.com',
      auth: AUTH_CODE,
      domain: HOST_DOMAIN,
      request: resource.resource_content,
      no_encrypt: '1',
    });
  } catch {
    return null;
  }

  const task = unpackData((res && res.data) ?? res);
  let link = (task && (task.download_link || task.url)) || null;
  if (!link && task && task.task_id) link = await readSseLink(task.task_id);
  return link;
}

// Ordena los formatos de mejor a peor opción para WhatsApp
function rank(resources, kind, wantQuality) {
  const list = resources.filter((r) => r.type === kind);

  if (kind === 'audio') {
    const idx = (r) => {
      const i = AUDIO_PREF.indexOf(String(r.format).toLowerCase());
      return i === -1 ? 99 : i;
    };
    return list.sort((a, b) => idx(a) - idx(b));
  }

  const height = (r) => {
    const m = String(r.quality || '').match(/(\d{3,4})/);
    return m ? Number(m[1]) : 0;
  };
  const notMp4 = (r) => (/mp4/i.test(r.format) ? 0 : 1);

  const under = list.filter((r) => height(r) > 0 && height(r) <= wantQuality).sort((a, b) => notMp4(a) - notMp4(b) || height(b) - height(a));
  const over = list.filter((r) => height(r) > wantQuality).sort((a, b) => notMp4(a) - notMp4(b) || height(a) - height(b));
  const unknown = list.filter((r) => !height(r));
  return [...under, ...over, ...unknown];
}

// Devuelve { url, title, quality, format } del mejor formato disponible
async function getLink(videoUrl, kind, wantQuality = 360, maxBytes = Infinity) {
  const info = await inspect(videoUrl);
  if (!info.resources.length) throw new Error('no encontró formatos para ese video');

  let ranked = rank(info.resources, kind, wantQuality);
  if (!ranked.length) throw new Error(`no hay formato de ${kind === 'audio' ? 'audio' : 'video'} disponible`);

  // Descarta los que se sabe que son demasiado pesados (si queda alguno)
  const light = ranked.filter((r) => {
    const bytes = Number(r.size);
    return !(Number.isFinite(bytes) && bytes > maxBytes);
  });
  if (light.length) ranked = light;

  for (const r of ranked.slice(0, 3)) {
    const link = await resolveLink(r);
    if (link) return { url: link, title: info.title, quality: r.quality, format: r.format };
  }

  throw new Error('no devolvió un link de descarga');
}

module.exports = { getLink, DOWNLOAD_HEADERS };
