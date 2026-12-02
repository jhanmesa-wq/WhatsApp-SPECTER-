const axios = require('axios');
const cheerio = require('cheerio');

const regex = {
  folder: /\.com\/folder\/([^\/]+)\/?/,
  file: /\.com\/(view|file)\/([a-zA-Z0-9]+)/,
  url: /https?:\/\/[^\s]*mediafire\.com[^\s]*/i,
};

async function extractDirectUrl(client, link) {
  const { data } = await client.get(link.replace('.com/view', '.com/file'));
  const $ = cheerio.load(data);
  const url = $('.input.popsok').attr('href');
  const size = $('.details li:nth-child(1) span').text().trim();

  if (!url || !/\/\/download\d+\.mediafire\.com\//.test(url)) {
    throw new Error('No se encontró el link de descarga directa');
  }

  return { url, size };
}

async function mediafire(link) {
  const client = axios.create({
    baseURL: 'https://www.mediafire.com',
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
    },
    timeout: 30000,
  });

  // ---------- Carpeta ----------
  if (regex.folder.test(link)) {
    const folderKey = link.match(regex.folder)?.[1];
    const [{ data: info }, { data: content }] = await Promise.all([
      client.get('/api/1.4/folder/get_info.php', {
        params: { folder_key: folderKey, response_format: 'json' },
      }),
      client.get('/api/1.4/folder/get_content.php', {
        params: {
          content_type: 'files',
          filter: 'all',
          order_by: 'name',
          order_direction: 'asc',
          chunk: 1,
          version: '1.5',
          folder_key: folderKey,
          response_format: 'json',
        },
      }),
    ]);

    const files = (content.response?.folder_content?.files || []).map((f) => ({
      filename: f.filename,
      mimetype: f.mimetype,
      url: f.links?.normal_download,
    }));

    return {
      type: 'folder',
      name: info.response?.folder_info?.name || 'Desconocido',
      files,
    };
  }

  // ---------- Archivo ----------
  const quickKey = link.match(regex.file)?.[2];
  if (!quickKey) throw new Error('Formato de link de MediaFire no válido');

  const [{ data: info }, web] = await Promise.all([
    client.get('/api/1.5/file/get_info.php', {
      params: { quick_key: quickKey, response_format: 'json' },
    }),
    extractDirectUrl(client, link).catch(() => ({})),
  ]);

  const fileInfo = info.response?.file_info || {};
  return {
    type: 'file',
    filename: fileInfo.filename || 'archivo',
    size: web.size || fileInfo.size || 'Desconocido',
    mimetype: fileInfo.mimetype || 'application/octet-stream',
    created: fileInfo.created || '-',
    url: web.url || fileInfo.links?.normal_download,
  };
}

module.exports = {
  name: 'mediafire',
  aliases: ['mf'],
  description: 'Descarga archivos o carpetas de MediaFire',

  async run({ sock, msg, from, text, prefix, commandName }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });
    const react = (emoji) =>
      sock.sendMessage(from, { react: { text: emoji, key: msg.key } });

    if (!text) {
      return reply(
        `📥 Ejemplo:\n${prefix}${commandName} https://www.mediafire.com/file/xxxx/archivo.zip`
      );
    }

    const link = (text.match(regex.url) || [])[0];
    if (!link) {
      return reply('❌ El link debe ser una URL válida de MediaFire.');
    }

    await react('⏳');

    try {
      const data = await mediafire(link.trim());

      if (data.type === 'folder') {
        if (!data.files.length) throw new Error('La carpeta está vacía o no se puede acceder');

        const caption =
`*📁 MEDIAFIRE FOLDER*

• *Carpeta:* ${data.name}
• *Total de archivos:* ${data.files.length}

_Enviando máximo los primeros 3 archivos..._`;

        await sock.sendMessage(from, { text: caption }, { quoted: msg });

        for (const file of data.files.slice(0, 3)) {
          if (!file.url) continue;
          await sock.sendMessage(
            from,
            {
              document: { url: file.url },
              fileName: file.filename,
              mimetype: file.mimetype || 'application/octet-stream',
            },
            { quoted: msg }
          );
        }
      } else {
        if (!data.url) throw new Error('No se encontró el link de descarga');

        const caption =
`*📥 MEDIAFIRE DOWNLOADER*

• *Nombre:* ${data.filename}
• *Tamaño:* ${data.size}
• *Tipo:* ${data.mimetype}
• *Subido:* ${data.created}`;

        await sock.sendMessage(
          from,
          {
            document: { url: data.url },
            fileName: data.filename,
            mimetype: data.mimetype,
            caption,
          },
          { quoted: msg }
        );
      }

      await react('✅');
    } catch (err) {
      console.error('[MEDIAFIRE ERROR]:', err);
      await react('❌');
      await reply(`⚠️ Error al obtener datos de MediaFire:\n${err.message}`);
    }
  },
};
