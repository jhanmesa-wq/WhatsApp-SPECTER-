const { requestSubCode } = require('../subbots');
const { jidToRealNumber } = require('../../utils/message');
const { numberToJid } = require('../../utils/helpers');

module.exports = {
  name: 'code',
  aliases: ['conectar', 'jadibot', 'serbot'],
  description: 'Genera un código para vincular tu WhatsApp como sub-bot',

  async run({ sock, msg, from, isGroup, args, sender, rawSender, senderNumber, isOwner, prefix, commandName, config }) {
    const reply = (t, mentions) =>
      sock.sendMessage(from, { text: t, ...(mentions ? { mentions } : {}) }, { quoted: msg });

    if (sock.isSubBot) {
      return reply('⚠️ Los sub-bots no pueden crear otros sub-bots. Usa este comando en el bot principal.');
    }
    if (!config.subbots.enabled) return reply('⚠️ Los sub-bots están desactivados.');

    const arg = (args[0] || '').replace(/\D/g, '');

    // Número al que se le genera el código: el de quien lo pide
    let number = senderNumber;

    if (sender.endsWith('@lid')) {
      // Versiones nuevas de WhatsApp: el número real puede venir oculto
      const real = await jidToRealNumber(sock, from, rawSender);
      if (real) {
        number = real;
      } else if (isOwner && arg) {
        number = arg;
      } else {
        return reply('⚠️ No pude verificar tu número desde este chat, así que no puedo generar el código. Pídele ayuda al owner.');
      }
    } else if (arg && arg !== senderNumber) {
      if (!isOwner) return reply('⛔ Solo puedes generar el código para *tu propio número*.');
      number = arg;
    }

    const mention = numberToJid(number);

    await reply(`⏳ Generando el código para @${number}...`, [mention]);

    // Se procesa en segundo plano para no bloquear la cola de comandos
    (async () => {
      const target = isGroup && config.subbots.codeInPrivateWhenGroup ? mention : from;

      const notify = (text) => sock.sendMessage(target, { text, mentions: [mention] });

      try {
        const code = await requestSubCode(number, notify);

        await sock.sendMessage(target, {
          text:
`🔑 *CÓDIGO DE VINCULACIÓN*

📱 Número: +${number}

1. Abre WhatsApp en ese teléfono
2. Ve a *Dispositivos vinculados*
3. Pulsa *Vincular un dispositivo*
4. Elige *Vincular con el número de teléfono*
5. Escribe el código de abajo

⌛ Vence en pocos minutos. Escríbelo sin pedir otro mientras tanto.`,
        });

        // El código solo, en otro mensaje, para copiarlo fácil
        await sock.sendMessage(target, { text: code });

        if (target !== from) {
          await sock.sendMessage(from, { text: `📩 @${number}, te mandé el código por privado.`, mentions: [mention] });
        }
      } catch (err) {
        await sock.sendMessage(from, { text: `⚠️ ${err.message}` }, { quoted: msg }).catch(() => {});
      }
    })();
  },
};
