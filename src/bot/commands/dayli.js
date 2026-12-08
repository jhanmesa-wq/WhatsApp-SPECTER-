const E = require('../../utils/economy');

module.exports = {
  name: 'dayli',
  aliases: ['daily', 'diario', 'bono'],
  description: 'Reclama tu bono diario (S/ 15,000 el primer día y S/ 10,000 los demás)',

  async run({ sock, msg, from, senderNumber, config }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });
    const eco = config.economy;

    const acc = E.account(senderNumber);
    const day = E.today();

    if (acc.lastDaily === day) {
      return reply('⏳ Ya reclamaste tu bono de hoy. Vuelve *mañana* por el siguiente.');
    }

    const first = !acc.dailyCount;
    const reward = first ? eco.dailyFirst : eco.dailyNext;

    acc.wallet += reward;
    acc.dailyCount += 1;
    acc.lastDaily = day;
    E.save();

    return reply(
`🎁 *BONO DIARIO*

Recibiste *${E.money(reward)}*${first ? ' (¡bono de bienvenida!)' : ''}

👛 Cartera: ${E.money(acc.wallet)}
🏦 Banco: ${E.money(acc.bank)}
📅 Bonos reclamados: ${acc.dailyCount}

💡 Guarda tu dinero en el banco con *.depositar* para que nadie te lo robe.`
    );
  },
};
