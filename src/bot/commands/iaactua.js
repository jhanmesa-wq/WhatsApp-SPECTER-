const { getGroup, setGroup } = require('../../utils/helpers');
const { canManage, clearHistory } = require('../ai');

const MAX = 500;

module.exports = {
  name: 'iaactua',
  aliases: ['iaprompt', 'iapersonalidad'],
  description: 'Define cómo debe actuar y responder la IA',

  async run(ctx) {
    const { sock, msg, from, text, prefix, commandName } = ctx;
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });

    if (!(await canManage(ctx))) {
      return reply(
        ctx.isGroup
          ? '🛡️ Solo los admins del grupo pueden cambiar cómo responde la IA.'
          : '💎 En privado, solo owners y usuarios premium pueden cambiarlo.'
      );
    }

    const input = (text || '').trim();

    if (!input) {
      const g = getGroup(from);
      return reply(
        `🎭 *Personalidad de la IA*\n\nActual: ${g.aiPrompt || '(por defecto)'}\n\n` +
          `Ejemplo:\n${prefix}${commandName} responde con acento peruano y sé divertido\n\n` +
          `Para volver a la normal: ${prefix}${commandName} reset`
      );
    }

    if (/^(reset|borrar|default|normal)$/i.test(input)) {
      setGroup(from, { aiPrompt: '' });
      clearHistory(from);
      return reply('✅ La IA volvió a su estilo normal.');
    }

    if (input.length > MAX) return reply(`❌ Es muy largo (máximo ${MAX} caracteres).`);

    setGroup(from, { aiPrompt: input });
    clearHistory(from);
    return reply(`✅ Listo. La IA ahora responderá así:\n\n_${input}_\n\nRecuerda activarla con ${prefix}ia on`);
  },
};
