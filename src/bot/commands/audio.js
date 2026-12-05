const { toVoiceNote } = require('../../utils/audio');

const base = 'aresample=48000';

// Voces genéricas: voz en español de síntesis + efectos
const VOICES = {
  1: { name: 'Español normal', tl: 'es', af: null },
  2: { name: 'Español grave', tl: 'es', af: `${base},asetrate=48000*0.85,aresample=48000,atempo=1.17647` },
  3: { name: 'Español agudo', tl: 'es', af: `${base},asetrate=48000*1.25,aresample=48000,atempo=0.8` },
  4: { name: 'Español rápido', tl: 'es', af: 'atempo=1.3' },
  5: { name: 'Robot', tl: 'es', af: `${base},asetrate=48000*0.9,aresample=48000,atempo=1.1111,tremolo=f=40:d=0.7,aecho=0.8:0.88:6:0.4` },
  6: { name: 'Inglés', tl: 'en', af: null },
  7: { name: 'Portugués', tl: 'pt', af: null },
};

async function tts(text, lang) {
  const url =
    'https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob' +
    `&tl=${encodeURIComponent(lang)}&q=${encodeURIComponent(text)}`;

  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36' },
    signal: AbortSignal.timeout(25000),
  });
  if (!res.ok) throw new Error(`El servicio de voz respondió HTTP ${res.status}.`);

  const type = res.headers.get('content-type') || '';
  if (!type.includes('audio')) throw new Error('El servicio de voz no devolvió audio.');

  const buf = Buffer.from(await res.arrayBuffer());
  if (!buf.length) throw new Error('El audio llegó vacío.');
  return buf;
}

module.exports = {
  name: 'audio',
  aliases: ['tts', 'voz'],
  description: 'Convierte un texto en nota de voz: audio texto|número de voz',

  async run({ sock, msg, from, text, prefix, commandName, config }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });
    const react = (emoji) => sock.sendMessage(from, { react: { text: emoji, key: msg.key } });
    const max = config.tts.maxChars;

    const list = Object.entries(VOICES).map(([n, v]) => `${n}. ${v.name}`).join('\n');
    const usage =
`🔊 *Texto a voz*

${prefix}${commandName} Hola, cómo estás
${prefix}${commandName} Hola, cómo estás|2

*Voces:*
${list}

Máximo ${max} caracteres.`;

    let input = (text || '').trim();
    if (!input) return reply(usage);

    // Formato: texto|número
    let voiceNumber = 1;
    const cut = input.lastIndexOf('|');
    if (cut !== -1) {
      const tail = input.slice(cut + 1).trim();
      if (/^\d+$/.test(tail)) {
        voiceNumber = parseInt(tail, 10);
        input = input.slice(0, cut).trim();
      }
    }

    const voice = VOICES[voiceNumber];
    if (!voice) return reply(`❌ Esa voz no existe.\n\n${usage}`);
    if (!input) return reply(usage);
    if (input.length > max) return reply(`❌ El texto es muy largo (máximo ${max} caracteres).`);

    await react('⏳');

    try {
      const mp3 = await tts(input, voice.tl);
      const ogg = await toVoiceNote(mp3, voice.af, 40);

      await sock.sendMessage(from, { audio: ogg, mimetype: 'audio/ogg; codecs=opus', ptt: true }, { quoted: msg });
      await react('✅');
    } catch (err) {
      console.error('[AUDIO]', err);
      await react('❌');
      await reply(`⚠️ No se pudo crear el audio:\n${err.message || err}`);
    }
  },
};
