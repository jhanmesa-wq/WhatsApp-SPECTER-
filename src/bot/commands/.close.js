const { invalidate } = require('../../utils/groups');

module.exports = {
  name: 'close',
  aliases: ['cerrar'],
  description: 'Cierra el grupo (solo admins pueden escribir)',
  groupOnly: true,
  adminOnly: true,
  botAdminOnly: true,

  async run({ sock, msg, from }) {
    await sock.groupSettingUpdate(from, 'announcement');
    invalidate(from);
    await sock.sendMessage(from, { text: '🔒 *Grupo cerrado.* Solo los admins pueden escribir.' }, { quoted: msg });
  },
};
