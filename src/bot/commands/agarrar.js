const E = require('../../utils/economy');
const { jidToNumber } = require('../../utils/helpers');
const { claim, lastEnded, money } = require('../maletin');

module.exports = {
  name: 'agarrar',
  aliases: ['grab', 'coger', 'cogermaletin'],
  description: 'Agarra el maletín que apareció en el grupo',
  groupOnly: true,
  mainOnly: true,

  async run({ sock, msg, from, rawSender, senderNumber }) {
    const reply = (t, mentions) =>
      sock.sendMessage(from, { text: t, ...(mentions ? { mentions } : {}) }, { quoted: msg });

    // El primero que llega se lo lleva
    const amount = claim(from, senderNumber);

    if (amount === null) {
      const last = lastEnded(from);
      if (last && last.type === 'claimed') return reply('🐢 Llegaste tarde: alguien ya agarró el maletín.');
      if (last && last.type === 'expired') return reply('⌛ El maletín ya venció.');
      return reply('💼 No hay ningún maletín en este grupo ahora mismo.');
    }

    const acc = E.account(senderNumber);
    acc.wallet += amount;
    E.save();

    return reply(
`🎉 *¡MALETÍN AGARRADO!*

@${jidToNumber(rawSender)} se llevó *${money(amount)}* 💰

👛 Cartera: ${E.money(acc.wallet)}
🏦 Banco: ${E.money(acc.bank)}`,
      [rawSender]
    );
  },
};
