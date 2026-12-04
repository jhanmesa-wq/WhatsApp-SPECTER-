const { generateWAMessageFromContent } = require('@whiskeysockets/baileys');

const normJid = (jid) => String(jid ?? '').replace(/:\d+@/, '@');

function buildViewOnceContent(text) {
  return {
    viewOnceMessageV2: {
      message: {
        extendedTextMessage: {
          text,
          stickerMessage: {
            url: 'https://mmg.whatsapp.net/v/t62.15575-24/838681769_1105927592371830_8363287242044725533_n.enc?ccb=11-4&oh=01_Q5Aa5wHO2cDTHJ8K7Ug84Xp3wo_2KZFhQBjU3c7zQ9K1wGPOeg&oe=6AEDD807&_nc_sid=5e03e0&mms3=true',
            fileSha256: 'N4NM86LkLKR2F8HOCOePzE0ba+gulykmpFsDC6Meg7Q=',
            fileEncSha256: 'NRVwxUfUdzTS+sFL27SrrLz5uzRtWhwiC+WuIS40Xck=',
            mediaKey: 'vTUIi4OyjHllkU5yOTPy4GgXWk2+0aHacW7pNK1ILAk=',
            mimetype: 'image/webp',
            height: 64,
            width: 64,
            directPath: '/v/t62.15575-24/838681769_1105927592371830_8363287242044725533_n.enc?ccb=11-4&oh=01_Q5Aa5wHO2cDTHJ8K7Ug84Xp3wo_2KZFhQBjU3c7zQ9K1wGPOeg&oe=6AEDD807&_nc_sid=5e03e0',
            fileLength: 590278,
            mediaKeyTimestamp: 1791367370,
            isAnimated: false,
            stickerSentTs: 1791384276000,
            isAvatar: false,
            isAiSticker: false,
            isLottie: false,
            premium: 0,
          },
          viewOnce: true,
        },
      },
    },
  };
}

module.exports = {
  name: 'tv2',
  aliases: ['txv', '1vista'],
  description: 'Envía un texto como mensaje de "ver una vez"',
  ownerOnly: true,

  async run({ sock, msg, from, text, prefix, commandName }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });

    if (!text || !text.trim()) {
      return reply(`👁️ Escribe el texto.\n\nEjemplo:\n${prefix}${commandName} hola mundo`);
    }

    if (!from || from === 'status@broadcast') return reply('❌ Chat de destino no válido.');

    if (typeof sock.relayMessage !== 'function') {
      return reply('❌ Esta conexión no tiene relayMessage().');
    }

    try {
      const userJid = normJid(sock.user && sock.user.id);
      if (!userJid) throw new Error('El bot todavía no tiene su JID disponible.');

      const built = generateWAMessageFromContent(from, buildViewOnceContent(text.trim()), { userJid });
      await sock.relayMessage(from, built.message, { messageId: built.key.id });
    } catch (err) {
      console.error('[TV2]', err);
      await reply(`❌ No se pudo enviar:\n${err.message || err}`);
    }
  },
};
