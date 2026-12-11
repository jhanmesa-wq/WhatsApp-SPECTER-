const dns = require('dns').promises;
const fs = require('fs');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');
const net = require('net');

function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return (
      a === 0 || a === 10 || a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) ||
      a >= 224
    );
  }
  if (net.isIPv6(ip)) {
    const l = ip.toLowerCase();
    return l === '::1' || l === '::' || l.startsWith('fc') || l.startsWith('fd') || l.startsWith('fe80') || l.startsWith('::ffff:');
  }
  return true;
}

// Solo permite links que apuntan a internet pública (nunca al propio servidor ni a redes internas)
async function assertPublicUrl(raw) {
  let u;
  try {
    u = new URL(raw);
  } catch {
    throw new Error('El link no es válido.');
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('El link debe empezar con http o https.');

  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw new Error('Ese link apunta a una dirección no permitida.');
    return u;
  }
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('Ese link apunta a una dirección no permitida.');
  }

  const addrs = await dns.lookup(host, { all: true });
  if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) {
    throw new Error('Ese link apunta a una dirección no permitida.');
  }
  return u;
}

async function fetchBuffer(raw, { maxBytes = 10 * 1024 * 1024, timeoutMs = 25000, maxRedirects = 3 } = {}) {
  let url = raw;

  for (let i = 0; i <= maxRedirects; i++) {
    const u = await assertPublicUrl(url);
    const res = await fetch(u, {
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36' },
    });

    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const loc = res.headers.get('location');
      if (!loc) throw new Error('Redirección inválida.');
      url = new URL(loc, u).toString();
      continue;
    }

    if (!res.ok) throw new Error(`El link respondió HTTP ${res.status}.`);
    if (Number(res.headers.get('content-length') || 0) > maxBytes) throw new Error('El archivo es demasiado grande.');

    const chunks = [];
    let size = 0;
    for await (const c of res.body) {
      size += c.length;
      if (size > maxBytes) throw new Error('El archivo es demasiado grande.');
      chunks.push(c);
    }
    return Buffer.concat(chunks);
  }

  throw new Error('El link tiene demasiadas redirecciones.');
}
// Descarga un archivo al disco, con límite de tamaño y sin entrar a direcciones internas
async function downloadToFile(raw, dest, { maxBytes = 64 * 1024 * 1024, timeoutMs = 120000, maxRedirects = 4, headers = {} } = {}) {
  let url = raw;

  for (let i = 0; i <= maxRedirects; i++) {
    const u = await assertPublicUrl(url);
    const res = await fetch(u, {
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/128.0 Safari/537.36',
        ...headers,
      },
    });

    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const loc = res.headers.get('location');
      if (!loc) throw new Error('Redirección inválida.');
      url = new URL(loc, u).toString();
      continue;
    }
    if (!res.ok) {
      let detail = '';
      try {
        const body = JSON.parse((await res.text()).slice(0, 2000));
        detail = body.message || body.error || '';
      } catch {
        // la respuesta no era JSON
      }
      throw new Error(`HTTP ${res.status}${detail ? ' – ' + String(detail).slice(0, 220) : ''}`);
    }
    const type = res.headers.get('content-type') || '';
    // Una página web o un JSON no es un audio ni un video
    if (/text\/html|application\/json/i.test(type)) throw new Error('el servidor devolvió una página en vez del archivo');

    const declared = Number(res.headers.get('content-length') || 0);
    if (declared > maxBytes) throw new Error('el archivo es demasiado grande');

    let size = 0;
    await pipeline(
      Readable.fromWeb(res.body),
      async function* (source) {
        for await (const chunk of source) {
          size += chunk.length;
          if (size > maxBytes) throw new Error('el archivo es demasiado grande');
          yield chunk;
        }
      },
      fs.createWriteStream(dest)
    );

    if (!size) throw new Error('el archivo llegó vacío');
    return { size, type };
  }

  throw new Error('demasiadas redirecciones');
}
module.exports = { assertPublicUrl, fetchBuffer, downloadToFile };
