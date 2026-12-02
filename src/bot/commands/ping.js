const { runtime } = require('../../utils/helpers');

module.exports = {
  name: 'ping',
  aliases: ['p', 'speed'],
  description: 'Mide la velocidad de respuesta del bot',

  async run({ sock, msg, from, config }) {
    const sentAt = Number(msg.messageTimestamp) * 1000;
    const latency = Math.max(0, Date.now() - sentAt);

    const text =
`🏓 *Pong!*

⚡ Latencia: *${latency} ms*
⏱️ Activo: *${runtime(process.uptime())}*
🤖 Bot: *${config.botName}*`;

    await sock.sendMessage(from, { text }, { quoted: msg });
  },
};
