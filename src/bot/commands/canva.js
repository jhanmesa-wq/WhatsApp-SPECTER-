module.exports = {
  name: 'txtcanva',
  aliases: ['canva', 'tfoto', 'textoimg'],
  description: 'Convierte un texto en imagen (Derydnta Canvas)',

  async run({ sock, msg, from, text, prefix, commandName }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });
    const react = (emoji) => sock.sendMessage(from, { react: { text: emoji, key: msg.key } });

    const input = (text || '').trim();
    if (!input) {
      return reply(`🖼️ Escribe el texto que quieres convertir.\n\nEjemplo:\n${prefix}${commandName} hola amigos`);
    }

    if (input.length > 200) return reply('❌ El texto es muy largo (máximo 200 caracteres).');

    await react('⏳');

    try {
      const api = new URL('https://apiii-xrina.my.id/canvas/derydnta');
      api.searchParams.set('text', input);

      const response = await fetch(api, { signal: AbortSignal.timeout(120000) });
      if (!response.ok) throw new Error(`Error de la API: HTTP ${response.status}`);

      const contentType = response.headers.get('content-type') || '';
      const buffer = Buffer.from(await response.arrayBuffer());

      if (!contentType.includes('image') || !buffer.length) {
        throw new Error('La API no devolvió una imagen válida.');
      }
      if (buffer.length > 15 * 1024 * 1024) throw new Error('La imagen es demasiado grande.');

      await sock.sendMessage(
        from,
        {
          image: buffer,
          caption: `✨ *TEXTO A IMAGEN*\n\n📝 *Texto:* ${input}`,
        },
        { quoted: msg }
      );

      await react('✅');
    } catch (err) {
      console.error('[CANVA]', err);
      await react('❌');
      await reply(`⚠️ No se pudo crear la imagen:\n${err.message || err}`);
    }
  },
};
