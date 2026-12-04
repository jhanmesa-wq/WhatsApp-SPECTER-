const { resolveLid } = require('../../utils/helpers');

module.exports = {
  name: 'myid',
  aliases: ['id', 'miid'],
  description: 'Muestra tu ID y si el bot te reconoce como owner',

  async run({ sock, msg, from, isGroup, rawSender, senderNumber, isOwner }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });

    const rawNumber = String(rawSender || '').split('@')[0].split(':')[0];
    const isLid = String(rawSender || '').endsWith('@lid');
    const known = isLid ? resolveLid(rawSender) : null;

    let text =
`🪪 *Tu identificación*

• ID del mensaje: ${rawSender}
• Número que usa el bot: ${senderNumber}
• Chat: ${isGroup ? 'grupo' : 'privado'}
• ¿Owner?: ${isOwner ? '✅ sí' : '❌ no'}`;

    if (isLid && !known) {
      text += `\n\n⚠️ Tu número viene oculto (LID) y no pude averiguarlo.\nSi eres owner, agrega en las variables de entorno:\nOWNER_LID=${rawNumber}`;
    } else if (isLid && known) {
      text += `\n\nℹ️ Tu LID (${rawNumber}) equivale al número ${known}.`;
    }

    if (!isOwner && !isLid) {
      text += '\n\nTu número no coincide con OWNER_NUMBER ni con los owners agregados.';
    }

    return reply(text);
  },
};
