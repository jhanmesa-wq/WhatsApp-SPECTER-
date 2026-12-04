const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const baileys = require('@whiskeysockets/baileys');
const { getMedia } = require('../../utils/media');

const { proto: WAProto, generateMessageIDV2, writeRandomPadMax16 } = baileys;

let WRITER = null;
try {
  const pb = require('protobufjs/minimal');
  WRITER = pb.Writer || (pb.default && pb.default.Writer) || null;
} catch {}

const SWATCHES = Object.freeze({
  rosa: 'ff69b4',
  azul: '1e90ff',
  morado: '9b59b6',
  negro: '121212',
  verde: '2ecc71',
  rojo: 'e74c3c',
  amarillo: 'f1c40f',
  naranja: 'e67e22',
  blanco: 'f5f6fa',
});

const MAX_IMAGE = 10 * 1024 * 1024;

// ¿Esta versión de Baileys trae lo necesario para cambiar el tema?
function isSupported(sock) {
  return Boolean(
    WRITER &&
      typeof generateMessageIDV2 === 'function' &&
      typeof writeRandomPadMax16 === 'function' &&
      sock.signalRepository &&
      typeof sock.signalRepository.encryptGroupMessage === 'function' &&
      typeof sock.sendNode === 'function'
  );
}

// Cifra la imagen del fondo y la sube a los servidores de WhatsApp
async function prepareWallpaperAsset(sock, rawBytes) {
  const key = crypto.randomBytes(32);
  const derived = Buffer.from(
    crypto.hkdfSync('sha256', key, Buffer.alloc(32), Buffer.from('WhatsApp Chat Wallpaper Keys'), 112)
  );

  const cipher = crypto.createCipheriv('aes-256-cbc', derived.subarray(16, 48), derived.subarray(0, 16));
  const body = Buffer.concat([cipher.update(rawBytes), cipher.final()]);
  const mac = crypto
    .createHmac('sha256', derived.subarray(48, 80))
    .update(Buffer.concat([derived.subarray(0, 16), body]))
    .digest()
    .subarray(0, 10);

  const encrypted = Buffer.concat([body, mac]);
  const shaPlain = crypto.createHash('sha256').update(rawBytes).digest();
  const shaEnc = crypto.createHash('sha256').update(encrypted).digest();

  const result = { mediaKey: key, fileEncSha256: shaEnc, fileSha256: shaPlain, dimLevel: 0 };

  // Intento 1: endpoint específico de fondos de chat
  const connInfo =
    (typeof sock.refreshMediaConn === 'function' && (await sock.refreshMediaConn(false).catch(() => null))) ||
    (typeof sock.refreshMediaConn === 'function' && (await sock.refreshMediaConn(true).catch(() => null)));

  if (connInfo && connInfo.auth) {
    const token = shaEnc.toString('base64url');
    const servers = connInfo.hosts && connInfo.hosts.length ? connInfo.hosts : [{ hostname: 'mmg.whatsapp.net' }];

    for (const srv of servers) {
      const host = srv.hostname || srv;
      const endpoint = `https://${host}/mms/chat-wallpaper-image/${encodeURIComponent(token)}?auth=${encodeURIComponent(connInfo.auth)}&token=${encodeURIComponent(token)}`;
      try {
        const r = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream', Origin: 'https://web.whatsapp.com' },
          body: encrypted,
          signal: AbortSignal.timeout(30000),
        });
        if (!r.ok) continue;
        const j = await r.json().catch(() => null);
        if (j && (j.direct_path || j.directPath)) {
          return { ...result, directPath: j.direct_path || j.directPath };
        }
      } catch {}
    }
  }

  // Intento 2: subida normal de media
  const tmp = path.join(os.tmpdir(), `wp_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.enc`);
  try {
    fs.writeFileSync(tmp, encrypted);
    const cdn = await sock.waUploadToServer(tmp, {
      fileEncSha256B64: shaEnc.toString('base64'),
      mediaType: 'image',
    });
    if (!cdn || !cdn.directPath) throw new Error('El servidor no devolvió la ruta de la imagen.');
    return { ...result, directPath: cdn.directPath };
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

// Construye el ajuste de tema (con el proto de Baileys si existe; si no, a mano)
function buildThemeNodeBytes(spec) {
  const ProtoClass = WAProto && WAProto.Message && WAProto.Message.ChatThemeSetting;
  if (ProtoClass && ProtoClass.encode) return ProtoClass.encode(ProtoClass.create(spec)).finish();

  const w = WRITER.create().uint32(8).int64(spec.settingTimestampMs);

  if (spec.clearTheme) {
    w.uint32(16).bool(true);
  } else if (spec.solidColor) {
    w.uint32(90)
      .fork()
      .uint32(13).fixed32(spec.solidColor.backgroundLightArgb)
      .uint32(21).fixed32(spec.solidColor.backgroundDarkArgb)
      .uint32(24).bool(true)
      .ldelim();
  } else if (spec.customImage) {
    const img = spec.customImage;
    w.uint32(106)
      .fork()
      .uint32(10).string(img.directPath)
      .uint32(18).bytes(img.mediaKey)
      .uint32(26).bytes(img.fileEncSha256)
      .uint32(34).bytes(img.fileSha256)
      .uint32(45).float(0)
      .ldelim();
  }

  return w.finish();
}

module.exports = {
  name: 'tema',
  aliases: ['tem', 'settema', 'theme', 'temagc'],
  description: 'Cambia el color o fondo del chat del grupo',
  groupOnly: true,
  adminOnly: true,
  mainOnly: true,

  async run({ sock, msg, from, text, groupMeta, prefix, commandName }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });
    const react = (emoji) => sock.sendMessage(from, { react: { text: emoji, key: msg.key } });

    if (!isSupported(sock)) {
      return reply(
        '⚠️ Tu versión de Baileys no trae lo necesario para cambiar el tema del grupo (cifrado de grupo y envío de nodos). Corre "npm run check" para ver qué soporta.'
      );
    }
    if (!groupMeta) return reply('❌ No pude leer los datos del grupo.');

    const arg = (text || '').trim();

    // ¿Hay una foto en el mensaje o en el mensaje respondido?
    let media = null;
    try {
      media = await getMedia(sock, msg);
    } catch (err) {
      return reply(`❌ No pude descargar la foto:\n${err.message}`);
    }
    const hasImage = Boolean(media && media.type === 'imageMessage');

    if (!arg && !hasImage) {
      return reply(
`🎨 *TEMA DEL GRUPO*

• Color hex: ${prefix}${commandName} #ff69b4
• Color rápido: ${prefix}${commandName} rosa
  (${Object.keys(SWATCHES).join(', ')})
• Fondo con foto: envía o responde a una foto con ${prefix}${commandName}
• Restablecer: ${prefix}${commandName} reset`
      );
    }

    await react('⏳');

    try {
      const spec = { settingTimestampMs: Date.now() };
      const hexCode =
        SWATCHES[arg.toLowerCase()] || (/^#?[0-9a-f]{6}$/i.test(arg) ? arg.replace('#', '') : null);
      let summary = '';

      if (/^(reset|restablecer|borrar|quitar|clear)$/i.test(arg)) {
        spec.clearTheme = true;
        summary = 'Tema original restablecido';
      } else if (hexCode) {
        const argb = (0xff000000 | parseInt(hexCode, 16)) >>> 0;
        spec.solidColor = { backgroundLightArgb: argb, backgroundDarkArgb: argb, isDoodleEnabled: true };
        summary = `Color #${hexCode.toUpperCase()}`;
      } else if (hasImage) {
        if (media.buffer.length > MAX_IMAGE) throw new Error('La foto es demasiado grande (máximo 10 MB).');
        spec.customImage = await prepareWallpaperAsset(sock, media.buffer);
        summary = 'Fondo con foto';
      } else {
        await react('❌');
        return reply(`❌ No entendí "${arg}". Usa un color hex, un nombre de color, una foto o "reset".`);
      }

      const envelope = WRITER.create()
        .uint32(98)
        .fork()
        .uint32(16).int32(34)
        .uint32(242).bytes(buildThemeNodeBytes(spec))
        .ldelim()
        .finish();

      const self = (sock.authState && sock.authState.creds && sock.authState.creds.me) || sock.user || {};
      const mode = groupMeta.addressingMode || 'pn';
      const meId = mode === 'lid' && self.lid ? self.lid : self.id;

      const { ciphertext } = await sock.signalRepository.encryptGroupMessage({
        group: from,
        data: writeRandomPadMax16(envelope),
        meId,
      });

      await sock.sendNode({
        tag: 'message',
        attrs: { id: generateMessageIDV2(self.id), to: from, type: 'media', addressing_mode: mode },
        content: [{ tag: 'enc', attrs: { v: '2', type: 'skmsg', mediatype: 'chat_theme' }, content: ciphertext }],
      });

      await react('✅');
      return reply(`✅ Tema del grupo enviado.\n🎨 ${summary}`);
    } catch (err) {
      console.error('[TEMA]', err);
      await react('❌');
      return reply(`❌ No se pudo cambiar el tema:\n${err.message || err}`);
    }
  },
};
