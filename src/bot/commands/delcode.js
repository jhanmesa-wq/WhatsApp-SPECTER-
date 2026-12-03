const { removeSub, hasSub } = require('../subbots');
const { jidToRealNumber } = require('../../utils/message');

module.exports = {
  name: 'delcode',
  aliases: ['desconectar', 'delsub', 'deljadibot'],
  description: 'Desconecta y borra tu sub-bot',

  async run({ sock, msg, from, args, sender, rawSender, senderNumber, isOwner }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });

    if (sock.isSubBot) {
      return reply('⚠️ Usa este comando en el bot principal.');
    }

    const arg = (args[0] || '').replace(/\D/g, '');
    let number = senderNumber;

    if (sender.endsWith('@lid')) {
      const real = await jidToRealNumber(sock, from, rawSender);
      if (real) {
        number = real;
      } else if (isOwner && arg) {
        number = arg;
      } else {
        return reply('⚠️ No pude verificar tu número. Quita el bot desde WhatsApp → Dispositivos vinculados.');
      }
    } else if (arg && arg !== senderNumber) {
      if (!isOwner) return reply('⛔ Solo puedes desconectar tu propio sub-bot.');
      number = arg;
    }

    if (!hasSub(number)) return reply('ℹ️ No tienes ningún sub-bot conectado.');

    await removeSub(number, null, { logout: true });
    return reply('✅ Sub-bot desconectado y sesión borrada.\n\nSi quieres, revisa también WhatsApp → Dispositivos vinculados y confirma que ya no aparece.');
  },
};
