const { getMedia } = require('../../utils/media');

// Sube la imagen a Uguu para obtener un link público
async function uploadUguu(buffer, filename = 'image.jpg') {
  const form = new FormData();
  form.append('files[]', new Blob([buffer], { type: 'image/jpeg' }), filename);

  const response = await fetch('https://uguu.se/upload', {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(120000),
  });

  if (!response.ok) throw new Error(`Error al subir a Uguu: HTTP ${response.status}`);

  const json = await response.json();
  const url =
    (json.files && json.files[0] && (json.files[0].url || json.files[0].url_full)) || json.url;

  if (!url || !/^https?:\/\//i.test(url)) {
    throw new Error('Uguu no devolvió un link de imagen.');
  }
  return url;
}

module.exports = {
  name: 'logo',
  aliases: ['auvalys', 'sposter'],
  description: 'Crea un póster estilo Auvalys con tu foto y canciones',

  async run({ sock, msg, from, text, prefix, commandName }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });
    const react = (emoji) => sock.sendMessage(from, { react: { text: emoji, key: msg.key } });

    try {
      const parts = (text || '').split('|').map((v) => v.trim()).filter(Boolean);

      // ¿Hay un link de imagen en el texto?
      let imageUrl = '';
      const urlIndex = parts.findIndex((v) => /^https?:\/\/\S+$/i.test(v));
      if (urlIndex !== -1) {
        imageUrl = parts[urlIndex];
        parts.splice(urlIndex, 1);
      }

      const songs = parts;

      if (!songs.length) {
        return reply(
`🎵 *Poster Auvalys*

Envía o responde a una foto con:
${prefix}${commandName} Canción 1 | Canción 2

O usa un link de imagen:
${prefix}${commandName} https://ejemplo.com/foto.jpg | Canción 1 | Canción 2

Máximo 5 canciones.`
        );
      }

      if (songs.length > 5) return reply('❌ ¡Máximo 5 canciones!');

      // Foto del mensaje o del mensaje citado
      if (!imageUrl) {
        const media = await getMedia(sock, msg);
        if (!media || media.type !== 'imageMessage' || !/image\/(jpe?g|png|webp)/i.test(media.mime)) {
          return reply('❌ Envía o responde a una *foto* primero.');
        }
        await react('⏳');
        imageUrl = await uploadUguu(media.buffer, 'auvalys-poster.jpg');
      } else {
        await react('⏳');
      }

      // Pedir el póster a la API
      const api = new URL('https://api.snowping.cfd/api/maker/auvalys-poster');
      api.searchParams.set('image', imageUrl);
      api.searchParams.set('songs', songs.join('|'));
      api.searchParams.set('mode', 'behind');

      const response = await fetch(api, {
        method: 'GET',
        signal: AbortSignal.timeout(180000),
      });
      if (!response.ok) throw new Error(`Error de la API: HTTP ${response.status}`);

      const json = await response.json();
      if (json.status !== 200 || !(json.result && json.result.url)) {
        throw new Error(json.message || 'La API no pudo crear el póster.');
      }

      // Descargar el resultado
      const result = await fetch(json.result.url, { signal: AbortSignal.timeout(120000) });
      if (!result.ok) throw new Error('No se pudo obtener el póster.');

      const poster = Buffer.from(await result.arrayBuffer());
      if (!poster.length) throw new Error('El póster llegó vacío.');

      await sock.sendMessage(
        from,
        {
          image: poster,
          caption:
            `❀ *AUVALYS POSTER* ❀\n\n` +
            `🎵 *Canciones:*\n` +
            songs.map((song, i) => `${i + 1}. ${song}`).join('\n') +
            `\n\n📦 Tamaño: ${(json.result && json.result.size) || 'Desconocido'}`,
        },
        { quoted: msg }
      );

      await react('✨');
    } catch (err) {
      console.error('[LOGO]', err);
      await react('❌');
      await reply(`⚠️ No se pudo crear el póster:\n${err.message || err}`);
    }
  },
};
