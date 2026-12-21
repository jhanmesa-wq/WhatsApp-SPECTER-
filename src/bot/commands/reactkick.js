const {
  groupOnly,
  adminOnly,
  getGroup,
  setGroup
} = require('../../utils/helpers');

module.exports = {
  name: 'reactkick',
  aliases: ['kickreact', 'expulsarreaccion'],
  description: 'Activa o desactiva la expulsión por reacción.',
  groupOnly: true,
  adminOnly: true,

  async execute({ sock, msg, from, args }) {
    if (!groupOnly(from)) return;
    if (!(await adminOnly(sock, from, msg))) return;

    const action = String(args[0] || '').toLowerCase();

    if (!['on', 'off'].includes(action)) {
      return sock.sendMessage(from, {
        text: 'Uso: .reactkick on/off'
      }, { quoted: msg });
    }

    const group = await getGroup(from);
    group.reactKick = action === 'on';

    await setGroup(from, group);

    return sock.sendMessage(from, {
      text: action === 'on'
        ? '✅ Kick por reacción activado. Reacciona al mensaje para aplicar la acción.'
        : '❌ Kick por reacción desactivado.'
    }, { quoted: msg });
  }
};
