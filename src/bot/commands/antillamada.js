const db = require('../../database/db');
const { groupOnly, adminOnly } = require('../../utils/helpers');

module.exports = {
  name: 'antillamada',
  aliases: ['anticall', 'antillamada'],
  description: 'Activa o desactiva el rechazo de llamadas.',
  groupOnly: true,
  adminOnly: true,

  async execute({ sock, msg, from, args }) {
    if (!groupOnly(from)) return;
    if (!(await adminOnly(sock, from, msg))) return;

    const action = String(args[0] || '').toLowerCase();

    if (!['on', 'off'].includes(action)) {
      return sock.sendMessage(from, {
        text: 'Uso: .antillamada on/off'
      }, { quoted: msg });
    }

    const settings = await db.get('bot_settings', {});
    settings.antillamada = action === 'on';

    await db.set('bot_settings', settings);

    return sock.sendMessage(from, {
      text: `✅ Antillamada ${action === 'on' ? 'activada' : 'desactivada'}.`
    }, { quoted: msg });
  }
};
