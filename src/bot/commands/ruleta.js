const E = require('../../utils/economy');

const REDS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);

const COLORS = {
  rojo: 'rojo', red: 'rojo', r: 'rojo',
  negro: 'negro', black: 'negro', n: 'negro',
  verde: 'verde', green: 'verde', v: 'verde',
};

const ICON = { rojo: '🔴', negro: '⚫', verde: '🟢' };

module.exports = {
  name: 'ruleta',
  aliases: ['roulette', 'apostar'],
  description: 'Apuesta a la ruleta: ruleta 500 rojo (cada 7 minutos)',

  async run({ sock, msg, from, args, senderNumber, prefix, commandName, config }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });
    const cfg = config.economy.ruleta;

    const acc = E.account(senderNumber);

    const usage =
`🎡 *RULETA*

${prefix}${commandName} <monto> <color>

*Colores:* rojo, negro (pagan x2) y verde (paga x15)
*Ejemplos:*
${prefix}${commandName} 500 rojo
${prefix}${commandName} all negro

Apuesta mínima ${E.money(cfg.min)}, máxima ${E.money(cfg.max)}.
👛 Cartera: ${E.money(acc.wallet)}`;

    // El color y el monto pueden ir en cualquier orden
    let color = null;
    let rawAmount = null;
    for (const a of args) {
      const c = COLORS[String(a).toLowerCase()];
      if (c && !color) color = c;
      else if (rawAmount === null) rawAmount = a;
    }
    if (!color || rawAmount === null) return reply(usage);

    let bet = E.parseAmount(rawAmount, Math.min(acc.wallet, cfg.max));
    if (bet === null || bet <= 0) return reply(`❌ Monto no válido.\n\n${usage}`);
    if (bet < cfg.min) return reply(`❌ La apuesta mínima es ${E.money(cfg.min)}.`);
    if (bet > cfg.max) return reply(`❌ La apuesta máxima es ${E.money(cfg.max)}.`);
    if (bet > acc.wallet) return reply(`❌ Solo tienes ${E.money(acc.wallet)} en la cartera.`);

    const left = E.cooldownLeft(acc, 'ruleta');
    if (left) return reply(`🎡 La ruleta está girando para otros. Vuelve en *${E.timeText(left)}*.`);

    E.startCooldown(acc, 'ruleta');

    // 37 casillas: 0 verde, 18 rojas y 18 negras
    const n = E.rand(0, 36);
    const result = n === 0 ? 'verde' : REDS.has(n) ? 'rojo' : 'negro';
    const head = `🎡 *RULETA*\n\nApostaste *${E.money(bet)}* al ${ICON[color]} ${color}.\nLa bola cayó en ${ICON[result]} *${n}*.\n\n`;

    if (result === color) {
      const profit = color === 'verde' ? bet * 14 : bet;
      acc.wallet += profit;
      E.save();
      return reply(`${head}🎉 *¡GANASTE!* +${E.money(profit)}\n\n👛 Cartera: ${E.money(acc.wallet)}`);
    }

    acc.wallet -= bet;
    E.save();
    return reply(`${head}😖 *Perdiste* ${E.money(bet)}.\n\n👛 Cartera: ${E.money(acc.wallet)}`);
  },
};
