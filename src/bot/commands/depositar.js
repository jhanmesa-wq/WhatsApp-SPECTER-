const E = require('../../utils/economy');

module.exports = {
  name: 'depositar',
  aliases: ['deposit', 'dep', 'guardar'],
  description: 'Guarda soles en el banco (a salvo de robos): depositar 500 o depositar all',

  async run({ sock, msg, from, args, senderNumber, prefix, commandName }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });

    const acc = E.account(senderNumber);
    if (!args[0]) {
      return reply(`🏦 Indica cuánto depositar:\n\n${prefix}${commandName} 500\n${prefix}${commandName} all\n\n👛 Cartera: ${E.money(acc.wallet)}`);
    }

    const amount = E.parseAmount(args[0], acc.wallet);
    if (amount === null || amount <= 0) return reply('❌ Escribe una cantidad válida (por ejemplo 500) o "all".');
    if (acc.wallet <= 0) return reply('❌ No tienes soles en la cartera.');
    if (amount > acc.wallet) return reply(`❌ Solo tienes ${E.money(acc.wallet)} en la cartera.`);

    acc.wallet -= amount;
    acc.bank += amount;
    E.save();

    return reply(`🏦 *DEPÓSITO*\n\nDepositaste *${E.money(amount)}*\n\n👛 Cartera: ${E.money(acc.wallet)}\n🏦 Banco: ${E.money(acc.bank)}`);
  },
};
