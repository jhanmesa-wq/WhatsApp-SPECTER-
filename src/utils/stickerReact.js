const fs = require('fs');
const path = require('path');
const { proto } = require('@whiskeysockets/baileys');

const DB_PATH = path.join(process.cwd(), 'data', 'reactstc.json');

const defaultStickers = [
  {
    url: 'https://mmg.whatsapp.net/v/t62.15575-24/894922890_1678089717315415_255903356458641713_n.enc?ccb=11-4&oh=01_Q5Aa6AGO_DGM8SkP5ToEhHJUsjtZtw6NivLLM4txAiymSdXPWw&oe=6B1BDA2E&_nc_sid=5e03e0&mms3=true',
    fileSha256: 'WOCe307UYxNKDcAYag4uWUaaJp9/xpMAqHov2oBIPxg=',
    fileEncSha256: 'X93MQJnKzN/43/xnMLNpkoE9SPwjNcmY99jPTgt72ms=',
    mediaKey: 'LKXxVemDrjWruYJ94Fpjv9Q+W0VIENQA61bW+8+AsaY=',
    mimetype: 'image/webp',
    directPath: '/v/t62.15575-24/894922890_1678089717315415_255903356458641713_n.enc?ccb=11-4&oh=01_Q5Aa6AGO_DGM8SkP5ToEhHJUsjtZtw6NivLLM4txAiymSdXPWw&oe=6B1BDA2E&_nc_sid=5e03e0',
    fileLength: '20656',
    mediaKeyTimestamp: '1794401946',
    isAnimated: false,
    isAvatar: false,
  },
  {
    url: 'https://mmg.whatsapp.net/v/t62.15575-24/900662826_2409242166557527_9076764323786323497_n.enc?ccb=11-4&oh=01_Q5Aa6AHaYJhEMRU9oMa5aF3xfUYQurxRDZbrJUEZnAE7FeB8FQ&oe=6B1BCCD2&_nc_sid=5e03e0&mms3=true',
    fileSha256: 'RGq/EDz1bYcVERFkxZzppOR5ToVES8nHjps1wL9t6MU=',
    fileEncSha256: 'Rws45tUJ7CNdmPI9s52+IEqPOS7xPQ8AojVeBT8lRSU=',
    mediaKey: 'E7MHDwag7gL7Ov8amcjsvwMldn2WPgk749cMlk8r2hs=',
    mimetype: 'image/webp',
    directPath: '/v/t62.15575-24/900662826_2409242166557527_9076764323786323497_n.enc?ccb=11-4&oh=01_Q5Aa6AHaYJhEMRU9oMa5aF3xfUYQurxRDZbrJUEZnAE7FeB8FQ&oe=6B1BCCD2&_nc_sid=5e03e0',
    fileLength: '21220',
    mediaKeyTimestamp: '1794401948',
    isAnimated: false,
    isAvatar: false,
  },
  {
    url: 'https://mmg.whatsapp.net/v/t62.15575-24/895426903_1419574746825808_3853756636803942171_n.enc?ccb=11-4&oh=01_Q5Aa6AFH6s8vbSz0TjnxQxiyAz9oPYTiTRa3kZw-VNOzaGpfTw&oe=6B1BEB59&_nc_sid=5e03e0&mms3=true',
    fileSha256: 'Xx5BCLy7UkcOHm4O+VQ25rwMKcdyn8w/hFUo8/3J9Ts=',
    fileEncSha256: 'u01RjK1S5l3H1kt6vVPHIXzJNZPazJloMuGaBsisFW0=',
    mediaKey: 'Um3ijAeZ/C3/XV9PVHaknicuE6jgQJuZkVR8h8whkAA=',
    mimetype: 'image/webp',
    directPath: '/v/t62.15575-24/895426903_1419574746825808_3853756636803942171_n.enc?ccb=11-4&oh=01_Q5Aa6AFH6s8vbSz0TjnxQxiyAz9oPYTiTRa3kZw-VNOzaGpfTw&oe=6B1BEB59&_nc_sid=5e03e0',
    fileLength: '20996',
    mediaKeyTimestamp: '1794401949',
    isAnimated: false,
    isAvatar: false,
  },
  {
    url: 'https://mmg.whatsapp.net/v/t62.15575-24/902324984_2049399972991216_5838907324256736677_n.enc?ccb=11-4&oh=01_Q5Aa6AF7KISLf7GmWl1b56lGgAmalueoOflTc6vs0dp-gEukCg&oe=6B1BC2BD&_nc_sid=5e03e0&mms3=true',
    fileSha256: 'WOmpmDHaQtzDvz2R0N8lP//tpGGcbys3u8wOBCOst1w=',
    fileEncSha256: 'tNrw+EO5Kv2IdkpVFrc827SxFc7Vga+3dOdwQaU5yQU=',
    mediaKey: 'uHnpXOZjGqCkYe3HpqDiSDBypJUvpRwAaMIZkKy6I8M=',
    mimetype: 'image/webp',
    directPath: '/v/t62.15575-24/902324984_2049399972991216_5838907324256736677_n.enc?ccb=11-4&oh=01_Q5Aa6AF7KISLf7GmWl1b56lGgAmalueoOflTc6vs0dp-gEukCg&oe=6B1BC2BD&_nc_sid=5e03e0',
    fileLength: '20684',
    mediaKeyTimestamp: '1794401949',
    isAnimated: false,
    isAvatar: false,
  },
  {
    url: 'https://mmg.whatsapp.net/v/t62.15575-24/904428803_1755362802684664_5579934426719489900_n.enc?ccb=11-4&oh=01_Q5Aa6AFuWUJL4AETZ0scFumdQsZq_eZNZuObe6xNGNkmvrJ2gg&oe=6B1BC291&_nc_sid=5e03e0&mms3=true',
    fileSha256: 'sXDN9mI6uWtRbRp4l4CeFoYJEq+rcAgTpt7uzqsROtY=',
    fileEncSha256: '/5c5Wvzc+92yiFDvA3f4tsTeXWm5NkI/YP1DED2GVWM=',
    mediaKey: 'hhvCIJRPW1HA6AWAorFEcvoZmCV518735D2n2lYOhZw=',
    mimetype: 'image/webp',
    directPath: '/v/t62.15575-24/904428803_1755362802684664_5579934426719489900_n.enc?ccb=11-4&oh=01_Q5Aa6AFuWUJL4AETZ0scFumdQsZq_eZNZuObe6xNGNkmvrJ2gg&oe=6B1BC291&_nc_sid=5e03e0',
    fileLength: '22456',
    mediaKeyTimestamp: '1794401950',
    isAnimated: false,
    isAvatar: false,
  },
  {
    url: 'https://mmg.whatsapp.net/v/t62.15575-24/901004651_1436260708123367_1423621444998706318_n.enc?ccb=11-4&oh=01_Q5Aa6AHdo0ux2jPhsNGWoDimzzMiqy1fXfs0Mpe_NpHHqWj7jQ&oe=6B1BC0B0&_nc_sid=5e03e0&mms3=true',
    fileSha256: 'E5zG3PjamWfpH0bdR8SjEPox2cMTjiB7ZjZLaGpVCcY=',
    fileEncSha256: 'UJaj2vNbKUt05HkS4/BuRnJR50lL8VkHnFyJ4EPzfyA=',
    mediaKey: '4Jcf9/aSZWyUkO1FOx8yIxd//81Xxn3VDDXxCpjd/Vw=',
    mimetype: 'image/webp',
    directPath: '/v/t62.15575-24/901004651_1436260708123367_1423621444998706318_n.enc?ccb=11-4&oh=01_Q5Aa6AHdo0ux2jPhsNGWoDimzzMiqy1fXfs0Mpe_NpHHqWj7jQ&oe=6B1BC0B0&_nc_sid=5e03e0',
    fileLength: '21226',
    mediaKeyTimestamp: '1794401952',
    isAnimated: false,
    isAvatar: false,
  },
  {
    url: 'https://mmg.whatsapp.net/v/t62.15575-24/902153501_1693143102467694_6181575002098987297_n.enc?ccb=11-4&oh=01_Q5Aa6AHU4mPUww-jVdNphEf8EQRhnlVLEVWCsgR8ytlvQaC5fA&oe=6B1BDC38&_nc_sid=5e03e0&mms3=true',
    fileSha256: 'ruxQK0IRpb5DY+mDVfOVPG+1FxvJNpzPsxBy9vlxwqw=',
    fileEncSha256: 'OP3dFTC5of1JIMlyKKDfL51nYcjhTqRyuOxKIoZeJjg=',
    mediaKey: 'vfXalTx0i//Se6OSvVivl757by8L4BhOrTANABYcrjI=',
    mimetype: 'image/webp',
    directPath: '/v/t62.15575-24/902153501_1693143102467694_6181575002098987297_n.enc?ccb=11-4&oh=01_Q5Aa6AHU4mPUww-jVdNphEf8EQRhnlVLEVWCsgR8ytlvQaC5fA&oe=6B1BDC38&_nc_sid=5e03e0',
    fileLength: '31788',
    mediaKeyTimestamp: '1794401980',
    isAnimated: false,
    isAvatar: false,
  },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = (min, max) => Math.floor(min + Math.random() * (max - min + 1));

// ---------- Base de datos (data/reactstc.json) ----------
function loadDB() {
  try {
    if (fs.existsSync(DB_PATH)) {
      const data = JSON.parse(fs.readFileSync(DB_PATH, 'utf-8'));
      return {
        autoChats: Array.isArray(data.autoChats) ? data.autoChats : [],
        stickers: Array.isArray(data.stickers) && data.stickers.length ? data.stickers : null,
      };
    }
  } catch {}
  return { autoChats: [], stickers: null };
}

function saveDB(db) {
  try {
    const dir = path.dirname(DB_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));
  } catch (err) {
    console.error('Error guardando reactstc.json:', err.message);
  }
}

function loadStickers() {
  return loadDB().stickers || defaultStickers;
}

function saveStickers(stickers) {
  const db = loadDB();
  db.stickers = stickers;
  saveDB(db);
}

function resetStickers() {
  const db = loadDB();
  db.stickers = null;
  saveDB(db);
}

function isAutoChat(chat) {
  return loadDB().autoChats.includes(chat);
}

function setAutoChat(chat, on) {
  const db = loadDB();
  db.autoChats = db.autoChats.filter((c) => c !== chat);
  if (on) db.autoChats.push(chat);
  saveDB(db);
}

// ¿Esta versión de Baileys entiende las reacciones con sticker?
function isSupported() {
  try {
    return 'messageAssociation' in proto.MessageContextInfo.prototype;
  } catch {
    return false;
  }
}

// delayRange: pausa aleatoria [min, max] en ms entre reacciones
async function sendStickerReact(sock, chatJid, targetKey, stickers, count, delayRange = [350, 900]) {
  const total = Math.min(Math.max(1, count), 100);
  for (let i = 0; i < total; i++) {
    const sticker = stickers[i % stickers.length];
    await sock.relayMessage(
      chatJid,
      {
        messageContextInfo: {
          messageAssociation: {
            associationType: 11,
            parentMessageKey: targetKey,
          },
        },
        stickerMessage: sticker,
      },
      {}
    );
    if (i < total - 1) await sleep(rand(delayRange[0], delayRange[1]));
  }
}

// Reacciona con sticker al mensaje recibido. Devuelve true si lo logró.
let warned = false;
async function reactWithSticker(sock, msg, count = 1) {
  if (!isSupported()) {
    if (!warned) {
      warned = true;
      console.log('⚠️ Tu versión de Baileys no soporta reacción con sticker. Uso emoji de respaldo.');
    }
    return false;
  }

  const from = msg.key.remoteJid;
  const isGroup = from.endsWith('@g.us');
  const fromMe = !!msg.key.fromMe;

  const targetKey = {
    remoteJid: from,
    fromMe,
    id: msg.key.id,
    ...(isGroup && !fromMe ? { participant: msg.key.participant } : {}),
  };

  await sendStickerReact(sock, from, targetKey, loadStickers(), count);
  return true;
}

// Auto reacción: reacciona a los mensajes entrantes de los chats con "rstc auto on"
async function autoReact(sock, msg) {
  try {
    if (!msg || !msg.key || !msg.message || msg.key.fromMe) return;
    const from = msg.key.remoteJid;
    if (!from || from === 'status@broadcast') return;
    if (!isAutoChat(from)) return;
    if (!isSupported()) return;

    // Ignora mensajes viejos (historial al reconectar)
    const ts = Number(msg.messageTimestamp) || 0;
    if (ts && Math.floor(Date.now() / 1000) - ts > 30) return;

    // Pausa aleatoria: nadie reacciona al instante exacto
    await sleep(rand(1500, 4000));
    await reactWithSticker(sock, msg, 1);
  } catch (err) {
    console.error('[AUTOREACT]', err.message);
  }
}

module.exports = {
  defaultStickers,
  loadStickers,
  saveStickers,
  resetStickers,
  isAutoChat,
  setAutoChat,
  isSupported,
  sendStickerReact,
  reactWithSticker,
  autoReact,
};
