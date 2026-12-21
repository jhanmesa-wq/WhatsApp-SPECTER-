const ICON = {
  connected: '🟢',
  waiting_pairing: '🟠',
  deploying: '🔄',
  creating: '⏳',
  failed: '🔴',
  empty: '⚪'
};

const LABEL = {
  connected: 'conectado',
  waiting_pairing: 'código enviado',
  deploying: 'desplegando',
  creating: 'creando',
  failed: 'error',
  empty: 'disponible'
};

module.exports = {
  name: 'subbots',
  aliases: ['listasubbots', 'sub'],
  description: 'Muestra los diez servicios independientes de Render',

  async run({ sock, msg, from, isOwner }) {
    if (sock.isSubBot) {
      return sock.sendMessage(from, {
        text: 'Consulta el estado de los diez servicios desde el bot principal.'
      }, { quoted: msg });
    }

    const { listWorkers } = require('../../services/renderServices');
    const slots = listWorkers();

    const connected = slots.filter(
      (item) => item.status === 'connected'
    ).length;

    let text = `🤖 *SPECTER — SERVICIOS INDEPENDIENTES*

🟢 Conectados: *${connected}/10*
📦 Espacios ocupados: *${slots.filter((item) => item.status !== 'empty').length}/10*`;

    if (isOwner) {
      text += '\n\n👑 *Estado de los espacios:*\n' +
        slots.map((item) => {
          const number = item.number ? ` · ${item.number}` : '';

          return `${ICON[item.status] || '⚪'} Bot ${item.slot}: ${LABEL[item.status] || item.status}${number}`;
        }).join('\n');
    }

    return sock.sendMessage(from, { text }, { quoted: msg });
  },
};
