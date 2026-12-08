const E = require('../../utils/economy');
const { numberToJid, jidToNumber } = require('../../utils/helpers');
const { resolveTarget } = require('../../utils/message');

module.exports = {
  name: 'robar',
  aliases: ['rob', 'steal'],
  description: 'Intenta robarle soles a alguien (solo de su cartera, cada 7 minutos)',

  async run({ sock, msg, from, text, senderNumber, prefix, commandName, config }) {
    const reply = (t, mentions) =>
      sock.sendMessage(from, { text: t, ...(mentions ? { mentions } : {}) }, { quoted: msg });
    const r = config.economy.robar;

    const target = await resolveTarget(sock, msg, text, from);
    if (!target) {
      return reply(`🦹 Indica a quién robar:\n\n${prefix}${commandName} @mención\n(o responde a su mensaje con ${prefix}${commandName})`);
    }

    const botNums = [sock.user && sock.user.id, sock.user && sock.user.lid].filter(Boolean).map(jidToNumber);
    if (target === senderNumber) return reply('🤨 No puedes robarte a ti mismo.');
    if (botNums.includes(target)) return reply('🤖 A mí no me puedes robar, no tengo nada.');

    const me = E.account(senderNumber);
    const left = E.cooldownLeft(me, 'robar');
    if (left) return reply(`🦹 Espera *${E.timeText(left)}* para volver a robar.`);

    const victim = E.existing(target);
    const mention = [numberToJid(target)];

    if (!victim || victim.wallet < r.minVictim) {
      return reply(`🤷 @${target} no lleva suficiente en la cartera (mínimo ${E.money(r.minVictim)}). Recuerda que el *banco* no se puede robar.`, mention);
    }

    E.startCooldown(me, 'robar');

    if (Math.random() < r.chance) {
      const pct = r.pct[0] + Math.random() * (r.pct[1] - r.pct[0]);
      const stolen = Math.max(1, Math.min(r.cap, Math.floor(victim.wallet * pct)));
      victim.wallet -= stolen;
      me.wallet += stolen;
      E.save();
      return reply(
        `🦹 *ROBO EXITOSO*\n\nLe quitaste *${E.money(stolen)}* a @${target}.\n\n👛 Tu cartera: ${E.money(me.wallet)}`,
        mention
      );
    }

    const fine = Math.min(me.wallet, E.rand(r.fine[0], r.fine[1]));
    me.wallet -= fine;
    victim.wallet += fine;
    E.save();
    return reply(
      `🚨 *TE DESCUBRIERON*\n\nFallaste el robo y le pagaste *${E.money(fine)}* a @${target} como compensación.\n\n👛 Tu cartera: ${E.money(me.wallet)}`,
      mention
    );
  },
};
