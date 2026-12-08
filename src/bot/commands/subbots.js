const MAX_LISTED = 15;

const ICON = { connected: '🟢', connecting: '🟡', waiting_pairing: '🟠', saved: '⚪', disconnected: '🔴' };
const NAME = {
  connected: 'conectado',
  connecting: 'conectando',
  waiting_pairing: 'esperando vinculación',
  saved: 'guardado',
  disconnected: 'desconectado',
};

module.exports = {
  name: 'subbots',
  aliases: ['listasubbots', 'sub'],
  description: 'Muestra cuántos sub-bots hay conectados',

  async run({ sock, msg, from, isOwner, prefix, config }) {
    const { listSubBots } = require('../subbots');
    const list = listSubBots();

    const connected = list.filter((b) => b.status === 'connected').length;
    const others = list.length - connected;

    let text =
`🤖 *SUB-BOTS*

🟢 Conectados: *${connected}*
⏳ Otros (conectando o guardados): *${others}*
📦 Cupos usados: *${list.length}/${config.subbots.max}*

💡 Para tener tu propio bot usa *${prefix}code*`;

    // Los números solo los ven los owners
    if (isOwner && list.length) {
      const lines = list
        .slice(0, MAX_LISTED)
        .map((b) => `${ICON[b.status] || '⚪'} +${b.number} (${NAME[b.status] || b.status})`);
      text += `\n\n👑 *Lista (solo owners):*\n${lines.join('\n')}`;
      if (list.length > MAX_LISTED) text += `\n…y ${list.length - MAX_LISTED} más.`;
    }

    return sock.sendMessage(from, { text }, { quoted: msg });
  },
};
