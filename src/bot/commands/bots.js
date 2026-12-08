const { runtime } = require('../../utils/helpers');

const STATUS = {
  connected: '🟢 Conectado',
  connecting: '🟡 Conectando',
  waiting_pairing: '🟠 Esperando vinculación',
  disconnected: '🔴 Desconectado',
};

module.exports = {
  name: 'bots',
  aliases: ['botprincipal', 'infobot'],
  description: 'Muestra el bot principal (el que se conecta desde la web)',

  async run({ sock, msg, from, commands, prefix, config }) {
    const { getStatus, getSocket } = require('../connection');
    const { listSubBots } = require('../subbots');

    const main = getSocket();
    const number = main && main.user ? String(main.user.id).split('@')[0].split(':')[0] : null;
    const subs = listSubBots().filter((b) => b.status === 'connected').length;

    // Si este mensaje lo atiende un sub-bot, se aclara
    const via = sock.isSubBot ? '\n\nℹ️ Esta respuesta la da un sub-bot; los datos son del bot principal.' : '';

    const text =
`🤖 *BOT PRINCIPAL*

📛 Nombre: ${config.botName}
📱 Número: ${number ? '+' + number : 'sin vincular'}
📡 Estado: ${STATUS[getStatus()] || getStatus()}
⏱️ Activo: ${runtime(process.uptime())}
⚙️ Comandos: ${new Set(commands.values()).size}
🔣 Prefijos: ${config.prefix.join(' ')}

🤖 Sub-bots conectados: ${subs} (más info con ${prefix}subbots)${via}`;

    return sock.sendMessage(from, { text }, { quoted: msg });
  },
};
