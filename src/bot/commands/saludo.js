const { getGroup, setGroup } = require('../../utils/helpers');
const { canManage } = require('../ai');
const { greetingUrl } = require('../autoreply');

module.exports = {
  name: 'saludo',
  aliases: ['holaaudio'],
  description: 'Responde con un audio cuando escriben hola o hl: saludo on/off',

  async run(ctx) {
    const { sock, msg, from, args, prefix, commandName } = ctx;
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });
    const opt = (args[0] || '').toLowerCase();

    if (!(await canManage(ctx))) {
      return reply(
        ctx.isGroup
          ? '🛡️ Solo los admins del grupo pueden usar este comando.'
          : '💎 En privado, solo owners y usuarios premium pueden usarlo.'
      );
    }

    if (opt !== 'on' && opt !== 'off') {
      const g = getGroup(from);
      return reply(
        `🔊 *Saludo con audio*\nEstado: ${g.saludo ? '✅ activado' : '❌ desactivado'}\n` +
          `Audio: ${greetingUrl() ? 'configurado' : 'sin configurar'}\n\n` +
          `Usa:\n${prefix}${commandName} on\n${prefix}${commandName} off\n\nEl owner define el audio con ${prefix}setsaludo <link>`
      );
    }

    setGroup(from, { saludo: opt === 'on' });

    if (opt === 'off') return reply('❌ Saludo con audio *desactivado* en este chat.');

    let text = '✅ Saludo con audio *activado*. Responderé con un audio cuando escriban *hola* o *hl*.';
    if (!greetingUrl()) text += `\n\n⚠️ Aún no hay audio. El owner debe configurarlo con ${prefix}setsaludo <link>`;
    return reply(text);
  },
};
