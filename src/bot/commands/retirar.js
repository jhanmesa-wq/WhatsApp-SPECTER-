const E = require('../../utils/economy');

module.exports = {
  name: 'retirar',
  aliases: ['withdraw', 'sacar'],
  description: 'Saca soles del banco: retirar 500 o retirar all',

  async run({ sock, msg, from, args, senderNumber, prefix, commandName }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });

    const acc = E.account(senderNumber);
    if (!args[0]) {
      return reply(`🏦 Indica cuánto retirar:\n\n${prefix}${commandName} 500\n${prefix}${commandName} all\n\n🏦 Banco: ${E.money(acc.bank)}`);
    }

    const amount = E.parseAmount(args[0], acc.bank);
    if (amount === null || amount <= 0) return reply('❌ Escribe una cantidad válida (por ejemplo 500) o "all".');
    if (acc.bank <= 0) return reply('❌ No tienes soles en el banco.');
    if (amount > acc.bank) return reply(`❌ Solo tienes ${E.money(acc.bank)} en el banco.`);

    acc.bank -= amount;
    acc.wallet += amount;
    E.save();

    return reply(`🏦 *RETIRO*\n\nRetiraste *${E.money(amount)}*\n\n👛 Cartera: ${E.money(acc.wallet)}\n🏦 Banco: ${E.money(acc.bank)}`);
  },
};
