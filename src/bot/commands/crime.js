const E = require('../../utils/economy');

module.exports = {
  name: 'crime',
  aliases: ['crimen', 'delito'],
  description: 'Arriésgate a un crimen: puedes ganar o perder soles (cada 7 minutos)',

  async run({ sock, msg, from, senderNumber, config }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });
    const c = config.economy.crime;

    const acc = E.account(senderNumber);
    const left = E.cooldownLeft(acc, 'crime');
    if (left) return reply(`🚔 La policía te está buscando. Espera *${E.timeText(left)}* para otro intento.`);

    E.startCooldown(acc, 'crime');

    if (Math.random() < c.chance) {
      const gain = E.rand(c.win[0], c.win[1]);
      acc.wallet += gain;
      E.save();
      return reply(`🕶️ *CRIMEN EXITOSO*\n\nTe salió el golpe y te quedaste con *${E.money(gain)}*.\n\n👛 Cartera: ${E.money(acc.wallet)}`);
    }

    const loss = Math.min(acc.wallet, E.rand(c.lose[0], c.lose[1]));
    acc.wallet -= loss;
    E.save();
    return reply(
      `🚔 *TE ATRAPARON*\n\nLa policía te descubrió y pagaste una multa de *${E.money(loss)}*.\n\n👛 Cartera: ${E.money(acc.wallet)}`
    );
  },
};
