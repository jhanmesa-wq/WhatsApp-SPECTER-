const config = require('../config');
const { getMeta, isAdminOf } = require('../utils/groups');

const histories = new Map(); // chat -> [{ role, content }]
const daily = new Map();     // numero -> { day, count }

const today = () => new Date().toISOString().slice(0, 10);

// ¿Quién puede activar la IA?
// En grupos: administradores.
// En privado: owners y usuarios premium.
async function canManage({ sock, from, isGroup, isOwner, user, rawSender, sender }) {
  if (isOwner) return true;

  if (!isGroup) return Boolean(user && user.premium);

  try {
    const meta = await getMeta(sock, from);
    return isAdminOf(meta, [rawSender, sender]);
  } catch {
    return false;
  }
}

// Control del límite diario.
function withinDaily(number) {
  const day = today();
  const e = daily.get(number);

  if (!e || e.day !== day) {
    daily.set(number, { day, count: 1 });
    return true;
  }

  if (e.count >= config.ai.dailyLimit) return false;

  e.count += 1;
  return true;
}

// Limpiar historial.
function clearHistory(chat) {
  histories.delete(chat);
}

// Gemini utiliza user y model como roles.
function mergeRoles(list) {
  const out = [];

  for (const m of list) {
    const role = m.role === 'assistant' ? 'model' : 'user';
    const last = out[out.length - 1];

    if (last && last.role === role) {
      last.parts[0].text += '\n' + m.content;
    } else {
      out.push({
        role,
        parts: [{ text: m.content }]
      });
    }
  }

  return out;
}

// Generar respuesta usando Google Gemini.
async function answer({ chat, name, text, persona, isGroup }) {
  const cfg = config.ai;

  if (!cfg.apiKey) {
    throw new Error('Falta GEMINI_API_KEY.');
  }

  const hist = histories.get(chat) || [];

  hist.push({
    role: 'user',
    content: isGroup ? `[${name}]: ${text}` : text
  });

  while (hist.length > cfg.historyTurns * 2) hist.shift();

  while (hist.length && hist[0].role !== 'user') {
    hist.shift();
  }

  const system =
    cfg.basePrompt +
    (persona
      ? `\n\nInstrucciones de estilo del administrador:\n${persona}`
      : '');

  const model = cfg.model || 'gemini-3.5-flash-lite';

  const url =
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': cfg.apiKey
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: system }]
      },
      contents: mergeRoles(hist),
      generationConfig: {
        maxOutputTokens: cfg.maxTokens || 2048,
        temperature: 0.8
      }
    }),
    signal: AbortSignal.timeout(40000)
  });

  if (!res.ok) {
    hist.pop();

    let detail = '';

    try {
      const j = await res.json();
      detail = j.error?.message || '';
    } catch {}

    throw new Error(
      `Gemini respondió HTTP ${res.status}. ${detail}`.trim()
    );
  }

  const data = await res.json();

  const reply = (data.candidates?.[0]?.content?.parts || [])
    .filter(part => typeof part.text === 'string')
    .map(part => part.text)
    .join('\n')
    .trim()
    .slice(0, 1800);

  if (!reply) {
    hist.pop();

    const reason = data.candidates?.[0]?.finishReason;

    throw new Error(
      `Gemini no devolvió texto.${reason ? ` Motivo: ${reason}` : ''}`
    );
  }

  hist.push({
    role: 'assistant',
    content: reply
  });

  histories.set(chat, hist);

  // Evitar que el historial crezca indefinidamente.
  if (histories.size > 200) {
    histories.delete(histories.keys().next().value);
  }

  return reply;
}

module.exports = {
  canManage,
  withinDaily,
  clearHistory,
  answer
};
  
