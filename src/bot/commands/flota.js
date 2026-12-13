const fleet = require('../fleet');

const NAME = { deploying: '🟡 creándose', code_sent: '🟠 esperando vinculación', linked: '🟢 vinculado' };

module.exports = {
  name: 'flota',
  aliases: ['mainbots', 'botsflota'],
  description: 'Lista o elimina los bots creados desde la web: flota [del número]',
  ownerOnly: true,
  mainOnly: true,

  async run({ sock, msg, from, args, prefix, commandName, config }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });

    if (config.role !== 'hub') return reply('ℹ️ Este comando solo funciona en el bot principal (hub).');

    const sub = (args[0] || '').toLowerCase();

    if (sub === 'del' || sub === 'borrar') {
      const number = (args[1] || '').replace(/\D/g, '');
      if (!number) return reply(`Uso: ${prefix}${commandName} del 51987654321`);
      try {
        await fleet.removeBot(number);
        return reply(`🗑️ Bot de +${number} eliminado (servicio de Render borrado).`);
      } catch (err) {
        return reply(`⚠️ ${err.message}`);
      }
    }

    const list = fleet.list();
    const { used, max } = fleet.slots();
    const lines = list.map((b) => `• +${b.number} — ${NAME[b.status] || b.status}`);
    return reply(
      `🤖 *FLOTA DE BOTS* (${used}/${max})\n\n${lines.join('\n') || 'Todavía no hay bots creados.'}\n\n` +
        `🗑️ Borrar uno: ${prefix}${commandName} del <número>`
    );
  },
};
