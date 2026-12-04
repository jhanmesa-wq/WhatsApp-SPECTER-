const { getQuotedSticker, downloadNode, isAnimatedWebp, webpToPng } = require('../../utils/sticker');

module.exports = {
  name: 'toimg',
  aliases: ['afoto', 'aimagen', 'tofoto'],
  description: 'Convierte un sticker en foto (responde al sticker)',

  async run({ sock, msg, from, prefix, commandName }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });
    const react = (emoji) => sock.sendMessage(from, { react: { text: emoji, key: msg.key } });

    const { sticker } = getQuotedSticker(msg);
    if (!sticker) return reply(`🖼️ Responde a un *sticker* con:\n${prefix}${commandName}`);

    await react('⏳');

    try {
      const buffer = await downloadNode(sticker, 'sticker');
      const animated = isAnimatedWebp(buffer);
      const png = await webpToPng(buffer);

      await sock.sendMessage(
        from,
        {
          image: png,
          caption: animated
            ? `🖼️ Primer cuadro del sticker animado.\nPara convertirlo en video usa ${prefix}tovid`
            : '🖼️ Sticker convertido a foto.',
        },
        { quoted: msg }
      );
      await react('✅');
    } catch (err) {
      console.error('[TOIMG]', err);
      await react('❌');
      await reply(`⚠️ No se pudo convertir el sticker:\n${err.message || err}`);
    }
  },
};
