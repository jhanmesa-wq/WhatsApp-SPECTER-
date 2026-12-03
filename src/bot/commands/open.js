const { invalidate } = require('../../utils/groups');

module.exports = {
  name: 'open',
  aliases: ['abrir'],
  description: 'Abre el grupo (todos pueden escribir)',
  groupOnly: true,
  adminOnly: true,
  botAdminOnly: true,

  async run({ sock, msg, from }) {
    await sock.groupSettingUpdate(from, 'not_announcement');
    invalidate(from);
    await sock.sendMessage(from, { text: '🔓 *Grupo abierto.* Todos pueden escribir.' }, { quoted: msg });
  },
};
