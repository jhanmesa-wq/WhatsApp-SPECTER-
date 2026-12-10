// Búsqueda de videos de YouTube (equivalente a la librería yt-search, con la API interna de YouTube)
const INNER_KEY = 'AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8';
const INNER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

function simpleText(node) {
  if (!node) return '';
  if (typeof node.simpleText === 'string') return node.simpleText;
  if (Array.isArray(node.runs)) return node.runs.map((r) => (r && r.text) || '').join('');
  return '';
}

// "1,234,567 views" -> 1234567
function parseViews(text) {
  const digits = String(text || '').replace(/\D/g, '');
  return digits ? Number(digits) : 0;
}

// "3:33" -> 213 · "1:02:03" -> 3723 · "LIVE" o vacío -> 0
function parseDuration(ts) {
  const parts = String(ts || '').split(':').map((p) => parseInt(p, 10));
  if (!parts.length || parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

// Recorre la respuesta y junta todos los videoRenderer
function collect(node, out, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 30) return;
  if (node.videoRenderer) {
    out.push(node.videoRenderer);
    return;
  }
  const values = Array.isArray(node) ? node : Object.values(node);
  for (const v of values) collect(v, out, depth + 1);
}

function fromRenderer(r) {
  const videoId = r && typeof r.videoId === 'string' ? r.videoId : '';
  if (!videoId) return null;

  const timestamp = simpleText(r.lengthText);
  const owner = r.ownerText && r.ownerText.runs && r.ownerText.runs[0];
  const browseId =
    owner && owner.navigationEndpoint && owner.navigationEndpoint.browseEndpoint
      ? owner.navigationEndpoint.browseEndpoint.browseId
      : '';

  const thumbs = (r.thumbnail && r.thumbnail.thumbnails) || [];
  const snippet =
    r.detailedMetadataSnippets &&
    r.detailedMetadataSnippets[0] &&
    r.detailedMetadataSnippets[0].snippetText &&
    r.detailedMetadataSnippets[0].snippetText.runs;

  return {
    videoId,
    url: `https://www.youtube.com/watch?v=${videoId}`,
    title: simpleText(r.title),
    thumbnail: thumbs.length ? thumbs[thumbs.length - 1].url || '' : '',
    description: Array.isArray(snippet) ? snippet.map((s) => s.text || '').join('') : '',
    views: parseViews(simpleText(r.viewCountText)),
    ago: simpleText(r.publishedTimeText),
    timestamp,
    seconds: parseDuration(timestamp),
    authorName: simpleText(r.ownerText),
    authorUrl: browseId ? `https://www.youtube.com/channel/${browseId}` : '',
  };
}

async function searchApi(query) {
  const res = await fetch(`https://www.youtube.com/youtubei/v1/search?key=${INNER_KEY}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'user-agent': INNER_UA,
      'x-youtube-client-name': '1',
      'x-youtube-client-version': '2.20240101.00.00',
    },
    body: JSON.stringify({
      context: { client: { clientName: 'WEB', clientVersion: '2.20240101.00.00', hl: 'en', gl: 'US' } },
      query,
    }),
    signal: AbortSignal.timeout(20000),
  });

  if (!res.ok) throw new Error(`La búsqueda de YouTube falló (HTTP ${res.status}).`);

  const data = await res.json().catch(() => null);
  if (!data) throw new Error('YouTube no devolvió datos válidos.');

  const renderers = [];
  collect(data.contents, renderers);
  return renderers.map(fromRenderer).filter(Boolean);
}
// Plan B: la página de resultados (a veces la API interna da 403 desde servidores)
async function searchPage(query) {
  const res = await fetch(`https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&hl=en`, {
    headers: { 'user-agent': INNER_UA, 'accept-language': 'en-US,en;q=0.9', cookie: 'CONSENT=YES+1' },
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`La búsqueda de YouTube falló (HTTP ${res.status}).`);

  const html = await res.text();
  const m = html.match(/var ytInitialData\s*=\s*(\{[\s\S]*?\});\s*<\/script>/);
  if (!m) throw new Error('YouTube no devolvió resultados legibles.');

  let data;
  try {
    data = JSON.parse(m[1]);
  } catch {
    throw new Error('YouTube devolvió resultados con un formato desconocido.');
  }

  const renderers = [];
  collect(data.contents, renderers);
  return renderers.map(fromRenderer).filter(Boolean);
}

async function search(query) {
  try {
    const list = await searchApi(query);
    if (list.length) return list;
  } catch (err) {
    console.error('[YTSEARCH] La API interna falló:', err.message);
  }
  return searchPage(query);
}
module.exports = { search, parseDuration, parseViews };
