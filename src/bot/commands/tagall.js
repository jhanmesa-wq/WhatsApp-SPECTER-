const { jidToNumber, participantNumbersSafe } = (() => {
  const h = require('../../utils/helpers');
  return { jidToNumber: h.jidToNumber, participantNumbersSafe: null };
})();
const { participantNumbers } = require('../../utils/groups');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = (min, max) => Math.floor(min + Math.random() * (max - min + 1));

const last = new Map();
const CHUNK = 100;

module.exports = {
  name: 'tagall',
  aliases: ['todos', 'invocar', 'everyone'],
  description: 'Menciona a todos los miembros del grupo',
  groupOnly: true,
  adminOnly: true,
  mainOnly: true,

  async run({ sock, msg, from, text, groupMeta, config }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });

    if (!groupMeta) return reply('❌ No pude leer los datos del grupo.');

    const wait = config.tags.cooldownMs - (Date.now() - (last.get(from) || 0));
    if (wait > 0) return reply(`⏳ Espera ${Math.ceil(wait / 1000)} segundos antes de volver a mencionar a todos.`);
    last.set(from, Date.now());

    const botNums = [sock.user && sock.user.id, sock.user && sock.user.lid].filter(Boolean).map(jidToNumber);
    const members = (groupMeta.participants || []).filter(
      (p) => !participantNumbers(p).some((n) => botNums.includes(n))
    );
    if (!members.length) return reply('ℹ️ No hay miembros para mencionar.');

    for (let i = 0; i < members.length; i += CHUNK) {
      const part = members.slice(i, i + CHUNK);
      const ids = part.map((p) => p.id);

      let body = '';
      if (i === 0) {
        body = `📢 *ATENCIÓN A TODOS* (${members.length})\n`;
        if (text) body += `\n${text}\n`;
        body += '\n';
      }
      body += part.map((p) => `➤ @${jidToNumber(p.id)}`).join('\n');

      await sock.sendMessage(from, { text: body, mentions: ids }, i === 0 ? { quoted: msg } : {});
      if (i + CHUNK < members.length) await sleep(rand(2000, 4000));
    }
  },
};
