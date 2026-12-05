const config = require('../config');
const { getMeta, isAdminOf } = require('../utils/groups');

const histories = new Map(); // chat -> [{ role, content }]
const daily = new Map();     // numero -> { day, count }

const today = () => new Date().toISOString().slice(0, 10);

// ¿Quién puede activar la IA? En grupos: admins. En privado: owners y premium.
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

function clearHistory(chat) {
  histories.delete(chat);
}

// La API exige roles alternados: se juntan los mensajes seguidos del mismo rol
function mergeRoles(list) {
  const out = [];
  for (const m of list) {
    const last = out[out.length - 1];
    if (last && last.role === m.role) last.content += '\n' + m.content;
    else out.push({ role: m.role, content: m.content });
  }
  return out;
}

async function answer({ chat, name, text, persona, isGroup }) {
  const cfg = config.ai;
  if (!cfg.apiKey) throw new Error('Falta ANTHROPIC_API_KEY.');

  const hist = histories.get(chat) || [];
  hist.push({ role: 'user', content: isGroup ? `[${name}]: ${text}` : text });

  while (hist.length > cfg.historyTurns * 2) hist.shift();
  while (hist.length && hist[0].role !== 'user') hist.shift();

  const system = cfg.basePrompt + (persona ? `\n\nInstrucciones de estilo del administrador:\n${persona}` : '');

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': cfg.apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: cfg.model,
      max_tokens: cfg.maxTokens,
      system,
      messages: mergeRoles(hist),
    }),
    signal: AbortSignal.timeout(40000),
  });

  if (!res.ok) {
    hist.pop();
    let detail = '';
    try {
      const j = await res.json();
      detail = (j.error && j.error.message) || '';
    } catch {}
    throw new Error(`La IA respondió HTTP ${res.status}. ${detail}`.trim());
  }

  const data = await res.json();
  const reply = (data.content || [])
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('\n')
    .trim()
    .slice(0, 1800);

  if (!reply) {
    hist.pop();
    throw new Error('La IA no devolvió texto.');
  }

  hist.push({ role: 'assistant', content: reply });
  histories.set(chat, hist);

  if (histories.size > 200) histories.delete(histories.keys().next().value);

  return reply;
}

module.exports = { canManage, withinDaily, clearHistory, answer };
