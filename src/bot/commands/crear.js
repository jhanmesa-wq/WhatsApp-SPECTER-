const path = require('path');
const { getQuotedText } = require('../../utils/media');
const { extractText } = require('../../utils/message');

const ALLOWED = {
  txt: 'text/plain',
  html: 'text/html',
  json: 'application/json',
  js: 'application/javascript',
  py: 'text/x-python',
};

const MAX_BYTES = 1024 * 1024; // 1 MB

function cleanName(raw) {
  let n = path.basename(String(raw || '').replace(/\\/g, '/'));
  n = n.replace(/[^\w.\- ]/g, '_').replace(/^\.+/, '').trim();
  return n.slice(0, 60);
}

// Quita los ``` que WhatsApp pone al formatear código en monoespaciado
function stripFence(s) {
  const t = s.trim();
  let m = t.match(/^```[A-Za-z0-9_+-]*\r?\n([\s\S]*?)\r?\n?```$/);
  if (m) return m[1];
  m = t.match(/^```([\s\S]*?)```$/);
  return m ? m[1] : s;
}

// Los teclados de celular cambian las comillas rectas por curvas, y eso rompe un JSON
function normalizeQuotes(s) {
  return s.replace(/[\u201C\u201D\u201E]/g, '"').replace(/[\u2018\u2019]/g, "'");
}

module.exports = {
  name: 'crear',
  aliases: ['create', 'crearchivo'],
  description: 'Crea un archivo (txt, html, json, js, py) con el texto que respondes',

  async run({ sock, msg, from, args, prefix, commandName }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });

    const usage =
`📄 *Crear archivo*

Responde a un texto con:
${prefix}${commandName} bot.txt

Tipos permitidos: ${Object.keys(ALLOWED).join(', ')}

Ejemplos:
${prefix}${commandName} pagina.html
${prefix}${commandName} datos.json
${prefix}${commandName} script.py

También puedes escribir el contenido en el mismo mensaje, después del nombre.`;

    if (!args.length) return reply(usage);

    // ----- Nombre y extensión -----
    let fileName = cleanName(args[0]);
    if (!fileName) return reply(`❌ Nombre de archivo no válido.\n\n${usage}`);

    let ext = path.extname(fileName).slice(1).toLowerCase();
    if (!ext) {
      fileName += '.txt';
      ext = 'txt';
    }
    if (!ALLOWED[ext]) {
      return reply(`❌ El tipo ".${ext}" no está permitido.\n\nPuedes crear: ${Object.keys(ALLOWED).join(', ')}`);
    }

    // ----- Contenido: el mensaje respondido, o el texto escrito después del nombre -----
    let content = getQuotedText(msg.message);

    if (!content) {
      const raw = extractText(msg.message);
      const at = raw.indexOf(args[0]);
      content = at >= 0 ? raw.slice(at + args[0].length).replace(/^[ \t]*\r?\n?/, '') : '';
    }

    if (!content || !content.trim()) {
      return reply(`❌ No hay contenido. Responde a un mensaje de texto.\n\n${usage}`);
    }

    content = stripFence(content);

    // ----- JSON: se valida y se ordena -----
    let note = '';
    if (ext === 'json') {
      try {
        content = JSON.stringify(JSON.parse(content), null, 2);
      } catch {
        try {
          content = JSON.stringify(JSON.parse(normalizeQuotes(content)), null, 2);
          note = '\nℹ️ Corregí las comillas curvas del teclado.';
        } catch {
          note = '\n⚠️ Ojo: el contenido no es un JSON válido. Lo creé tal cual.';
        }
      }
    }

    const buffer = Buffer.from(content, 'utf8');
    if (buffer.length > MAX_BYTES) return reply('❌ El archivo es demasiado grande (máximo 1 MB).');

    await sock.sendMessage(
      from,
      {
        document: buffer,
        fileName,
        mimetype: ALLOWED[ext],
        caption: `✅ *${fileName}* creado (${buffer.length} bytes).${note}`,
      },
      { quoted: msg }
    );
  },
};
