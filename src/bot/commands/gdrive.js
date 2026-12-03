const { getQuotedText } = require('../../utils/media');

const formatBytes = (bytes, decimals = 2) => {
  if (!bytes || bytes === 0) return '0 Bytes';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
};

async function GDriveDl(url) {
  if (!url || !/drive\.google\.com/i.test(url)) throw new Error('URL de Google Drive no válida.');

  const id = (url.match(/\/?id=([^&]+)/i) || url.match(/\/d\/([^/]+)/i) || [])[1];
  if (!id) throw new Error('No se encontró el ID del archivo de Google Drive.');

  const res = await fetch(`https://drive.google.com/uc?id=${id}&authuser=0&export=download`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
      origin: 'https://drive.google.com',
      'user-agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      'x-drive-first-party': 'DriveWebUi',
      'x-json-requested': 'true',
    },
    signal: AbortSignal.timeout(30000),
  });

  const rawText = await res.text();
  const cleanJson = rawText.startsWith(")]}'") ? rawText.slice(4) : rawText;

  let parsed;
  try {
    parsed = JSON.parse(cleanJson);
  } catch {
    throw new Error('Google Drive no devolvió datos válidos. El archivo puede ser privado.');
  }

  const { fileName, sizeBytes, downloadUrl } = parsed;
  if (!downloadUrl) throw new Error('Descarga limitada o el archivo requiere permiso de acceso.');

  let mimetype = 'application/octet-stream';
  try {
    const headRes = await fetch(downloadUrl, { method: 'HEAD', signal: AbortSignal.timeout(20000) });
    mimetype = headRes.headers.get('content-type') || mimetype;
  } catch {}

  return {
    downloadUrl,
    fileName: fileName || `gdrive_file_${id}`,
    fileSize: formatBytes(Number(sizeBytes) || 0),
    mimetype,
  };
}

module.exports = {
  name: 'gdrive',
  aliases: ['gd', 'gdrived', 'googledrive'],
  description: 'Descarga archivos de Google Drive',

  async run({ sock, msg, from, text, prefix, commandName }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });
    const react = (emoji) => sock.sendMessage(from, { react: { text: emoji, key: msg.key } });

    const input = (text || getQuotedText(msg.message) || '').trim();
    if (!input) {
      return reply(`📂 Ejemplo:\n${prefix}${commandName} https://drive.google.com/file/d/xxxxxx/view`);
    }

    const urlMatch = input.match(/https?:\/\/drive\.google\.com\/\S+/i);
    if (!urlMatch) {
      return reply('❌ ¡URL no válida! Usa un link de drive.google.com.');
    }

    await react('⏳');

    try {
      const res = await GDriveDl(urlMatch[0]);

      const caption =
`*📂 GOOGLE DRIVE DOWNLOADER*

• *Nombre:* ${res.fileName}
• *Tamaño:* ${res.fileSize}
• *Tipo:* ${res.mimetype}`;

      await sock.sendMessage(
        from,
        {
          document: { url: res.downloadUrl },
          fileName: res.fileName,
          mimetype: res.mimetype,
          caption,
        },
        { quoted: msg }
      );

      await react('✅');
    } catch (err) {
      console.error('[GDRIVE ERROR]:', err);
      await react('❌');
      await reply(`⚠️ No se pudo descargar el archivo de Google Drive:\n${err.message}`);
    }
  },
};
