const { jidToNumber } = require('../../utils/helpers');
const { participantNumbers } = require('../../utils/groups');
const { extractText } = require('../../utils/message');
const { getQuotedText } = require('../../utils/media');

const last = new Map();

module.exports = {
  name: 'tag',
  aliases: ['hidetag', 'notificar'],
  description: 'Envía tu texto mencionando a todos, sin que se vea la lista',
  groupOnly: true,
  adminOnly: true,
  mainOnly: true,

  async run({ sock, msg, from, groupMeta, isBotAdmin, prefix, commandName, config }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });

    if (!groupMeta) return reply('❌ No pude leer los datos del grupo.');

    // Se toma el texto del mensaje original para conservar los saltos de línea
    let body = extractText(msg.message).replace(/^\S+[ \t]*/, '').trim();
    if (!body) body = (getQuotedText(msg.message) || '').trim();

    if (!body) {
      return reply(`📣 Escribe el texto:\n\n${prefix}${commandName} Hola a todos\n\nO responde a un mensaje de texto con ${prefix}${commandName}.`);
    }
    if (body.length > 1500) return reply('❌ El texto es muy largo (máximo 1500 caracteres).');

    const wait = config.tags.cooldownMs - (Date.now() - (last.get(from) || 0));
    if (wait > 0) return reply(`⏳ Espera ${Math.ceil(wait / 1000)} segundos antes de usar ${prefix}${commandName} otra vez.`);
    last.set(from, Date.now());

    const botNums = [sock.user && sock.user.id, sock.user && sock.user.lid].filter(Boolean).map(jidToNumber);
    const ids = (groupMeta.participants || [])
      .filter((p) => !participantNumbers(p).some((n) => botNums.includes(n)))
      .map((p) => p.id);

    // Sin "quoted": el mensaje sale limpio, solo con el texto (todos reciben la mención)
    await sock.sendMessage(from, { text: body, mentions: ids });

    // Si el bot es admin, borra el comando para que solo se vea el texto
    if (isBotAdmin) await sock.sendMessage(from, { delete: msg.key }).catch(() => {});
  },
};
