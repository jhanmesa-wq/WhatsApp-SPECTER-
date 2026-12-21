const { groupOnly, adminOnly, getGroup, setGroup } = require('../../utils/helpers');

module.exports = {
  name: 'bot',
  aliases: ['botestado'],
  description: 'Activa o pausa las respuestas del bot en el grupo.',
  groupOnly: true,
  adminOnly: true,

  async execute({ sock, msg, from, args }) {
    if (!groupOnly(from)) return;
    if (!(await adminOnly(sock, from, msg))) return;

    const action = String(args[0] || '').toLowerCase();

    if (!['on', 'off'].includes(action)) {
      return sock.sendMessage(from, {
        text: 'Uso: .bot on/off'
      }, { quoted: msg });
    }

    const group = await getGroup(from);
    group.botEnabled = action === 'on';

    await setGroup(from, group);

    return sock.sendMessage(from, {
      text: action === 'on'
        ? '✅ Bot activado en este grupo.'
        : '⏸️ Bot pausado en este grupo.'
    }, { quoted: msg });
  }
};
