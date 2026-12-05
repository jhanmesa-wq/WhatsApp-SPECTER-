const { proto, generateWAMessageFromContent, prepareWAMessageMedia } = require('@whiskeysockets/baileys');

const quickReply = (text, id) => ({
  name: 'quick_reply',
  buttonParamsJson: JSON.stringify({ display_text: text, id }),
});

const urlButton = (text, url) => ({
  name: 'cta_url',
  buttonParamsJson: JSON.stringify({ display_text: text, url, merchant_url: url }),
});

// Mensaje con botones (y foto arriba si se pasa imageUrl)
async function sendButtons(sock, from, { text, footer = '', buttons, mentions = [], imageUrl = null }) {
  const isGroup = from.endsWith('@g.us');
  const IM = proto.Message.InteractiveMessage;

  let header = IM.Header.create({ title: '', subtitle: '', hasMediaAttachment: false });
  if (imageUrl) {
    const media = await prepareWAMessageMedia({ image: { url: imageUrl } }, { upload: sock.waUploadToServer });
    header = IM.Header.create({
      imageMessage: media.imageMessage,
      title: '',
      subtitle: '',
      hasMediaAttachment: true,
    });
  }

  const content = generateWAMessageFromContent(
    from,
    {
      viewOnceMessage: {
        message: {
          messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 },
          interactiveMessage: IM.create({
            body: IM.Body.create({ text }),
            footer: IM.Footer.create({ text: footer }),
            header,
            nativeFlowMessage: IM.NativeFlowMessage.create({ buttons }),
            contextInfo: { mentionedJid: mentions },
          }),
        },
      },
    },
    { userJid: sock.user.id }
  );

  const additionalNodes = [
    {
      tag: 'biz',
      attrs: {},
      content: [
        {
          tag: 'interactive',
          attrs: { type: 'native_flow', v: '1' },
          content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }],
        },
      ],
    },
  ];
  if (!isGroup) additionalNodes.push({ tag: 'bot', attrs: { biz_bot: '1' } });

  await sock.relayMessage(from, content.message, { messageId: content.key.id, additionalNodes });
}

module.exports = { sendButtons, quickReply, urlButton };
