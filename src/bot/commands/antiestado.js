const db = require('../../database/db');
const { groupOnly, adminOnly } = require('../../utils/helpers');

module.exports = {
  name: 'antiestado',
  aliases: ['antistatus', 'noestado'],
  description: 'Activa o desactiva el filtro de estados.',
  groupOnly: true,
  adminOnly: true,

  async execute({ sock, msg, from, args }) {
    if (!groupOnly(from)) return;
    if (!(await adminOnly(sock, from, msg))) return;

    const action = String(args[0] || '').toLowerCase();

    if (!['on', 'off'].includes(action)) {
      return sock.sendMessage(from, {
        text: 'Uso: .antiestado on/off'
      }, { quoted: msg });
    }

    const settings = await db.get('bot_settings', {});
    settings.antiestado = action === 'on';

    await db.set('bot_settings', settings);

    return sock.sendMessage(from, {
      text: `✅ Antiestado ${action === 'on' ? 'activado' : 'desactivado'}.`
    }, { quoted: msg });
  }
};
