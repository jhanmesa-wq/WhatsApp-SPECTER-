const E = require('../../utils/economy');

const FLAVOR = [
  'Picaste en una mina de cobre',
  'Encontraste una veta de plata',
  'Bajaste a la mina y sacaste oro',
  'Excavaste en el cerro y hallaste minerales',
  'Un minero te vendió un lote de cuarzo',
];

module.exports = {
  name: 'minar',
  aliases: ['mine', 'mineria'],
  description: 'Mina y gana soles (una vez cada 7 minutos)',

  async run({ sock, msg, from, senderNumber, config }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });
    const eco = config.economy;

    const acc = E.account(senderNumber);
    const left = E.cooldownLeft(acc, 'minar');
    if (left) return reply(`⛏️ Estás cansado. Vuelve a minar en *${E.timeText(left)}*.`);

    const gain = E.rand(eco.minar[0], eco.minar[1]);
    acc.wallet += gain;
    E.startCooldown(acc, 'minar');
    E.save();

    return reply(`⛏️ *MINERÍA*\n\n${FLAVOR[E.rand(0, FLAVOR.length - 1)]} y ganaste *${E.money(gain)}*.\n\n👛 Cartera: ${E.money(acc.wallet)}`);
  },
};
