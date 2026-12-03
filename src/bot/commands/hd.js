const { getMedia } = require('../../utils/media');

const MAX_SIDE = 4096; // lado máximo de la imagen final

module.exports = {
  name: 'hd',
  aliases: ['fotohd'],
  description: 'Mejora la calidad de una foto (responde a una imagen)',

  async run({ sock, msg, from, prefix, commandName }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });
    const react = (emoji) => sock.sendMessage(from, { react: { text: emoji, key: msg.key } });

    let sharp;
    try {
      sharp = require('sharp');
    } catch {
      return reply('⚠️ Falta la librería "sharp" o no funciona en este equipo. Instálala con: npm install sharp');
    }

    try {
      const media = await getMedia(sock, msg);
      if (!media || media.type !== 'imageMessage') {
        return reply(`🖼️ Envía o responde a una *foto* con:\n${prefix}${commandName}`);
      }

      await react('⏳');

      const meta = await sharp(media.buffer).rotate().metadata();
      const w = meta.width || 0;
      const h = meta.height || 0;
      if (!w || !h) throw new Error('No se pudo leer la imagen.');

      // Amplía hasta 2x sin pasar del lado máximo
      const factor = Math.min(2, MAX_SIDE / Math.max(w, h));
      const upscale = factor > 1.05;
      const newW = upscale ? Math.round(w * factor) : w;
      const newH = upscale ? Math.round(h * factor) : h;

      let pipeline = sharp(media.buffer).rotate();
      if (upscale) {
        pipeline = pipeline.resize({ width: newW, height: newH, kernel: 'lanczos3' });
      }

      const output = await pipeline
        .median(1)
        .sharpen({ sigma: 1.2, m1: 1, m2: 2 })
        .modulate({ saturation: 1.1, brightness: 1.02 })
        .jpeg({ quality: 92, mozjpeg: true })
        .toBuffer();

      await sock.sendMessage(
        from,
        {
          image: output,
          caption:
`✨ *FOTO MEJORADA*

📐 Original: ${w}x${h}
📐 Resultado: ${newW}x${newH}`,
        },
        { quoted: msg }
      );

      await react('✅');
    } catch (err) {
      console.error('[HD]', err);
      await react('❌');
      await reply(`⚠️ No se pudo mejorar la foto:\n${err.message || err}`);
    }
  },
};
