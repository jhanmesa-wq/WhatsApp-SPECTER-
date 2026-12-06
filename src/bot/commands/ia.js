const { getGroup, setGroup } = require('../../utils/helpers');
const { canManage, clearHistory } = require('../ai');

module.exports = {
  name: 'ia',
  aliases: ['ai', 'chatbot'],
  description: 'Activa o desactiva la IA que responde sin comandos: ia on/off',

  async run(ctx) {
    const { sock, msg, from, args, prefix, commandName, config } = ctx;
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });
    const opt = (args[0] || '').toLowerCase();

    if (!(await canManage(ctx))) {
      return reply(
        ctx.isGroup
          ? '🛡️ Solo los admins del grupo pueden activar la IA.'
          : '💎 En privado, solo owners y usuarios premium pueden activar la IA.'
      );
    }

    if (opt !== 'on' && opt !== 'off') {
      const g = getGroup(from);

      return reply(
        `🤖 *IA GEMINI*\nEstado: ${g.ai ? '✅ activada' : '❌ desactivada'}\n` +
          `Personalidad: ${g.aiPrompt ? g.aiPrompt.slice(0, 120) : '(por defecto)'}\n\n` +
          `Usa:\n${prefix}${commandName} on\n${prefix}${commandName} off\n` +
          `${prefix}iaactua <cómo debe responder>`
      );
    }

    if (opt === 'on' && !config.ai.apiKey) {
      return reply('⚠️ Falta configurar GEMINI_API_KEY en las variables de entorno de Render.');
    }

    setGroup(from, { ai: opt === 'on' });

    if (opt === 'off') clearHistory(from);

    if (opt === 'off') {
      return reply('❌ IA *desactivada* en este chat.');
    }

    const modo =
      ctx.isGroup && config.ai.groupMode === 'mention'
        ? 'Responderá cuando la mencionen o le respondan a un mensaje.'
        : 'Responderá a los mensajes sin necesidad de comandos.';

    return reply(
      `✅ IA *GEMINI ACTIVADA*.\n${modo}\n\n` +
        `Para cambiar su estilo: ${prefix}iaactua <instrucciones>\n\n` +
        `🧠 Motor: Google Gemini\n` +
        `ℹ️ Los mensajes del chat se envían a Google Gemini para generar las respuestas.`
    );
  },
};
