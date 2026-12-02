const fs = require('fs');
const path = require('path');
const { normalizeMessageContent } = require('@whiskeysockets/baileys');
const config = require('../config');
const { jidToNumber, isOwnerNumber, getUser } = require('../utils/helpers');

// ---------- Carga automática de comandos ----------
const commands = new Map();
const commandsDir = path.join(__dirname, 'commands');

function loadCommands() {
  commands.clear();
  const files = fs.readdirSync(commandsDir).filter((f) => f.endsWith('.js'));
  for (const file of files) {
    try {
      const cmd = require(path.join(commandsDir, file));
      if (!cmd.name || typeof cmd.run !== 'function') {
        console.log(`⚠️ Comando inválido omitido: ${file}`);
        continue;
      }
      commands.set(cmd.name.toLowerCase(), cmd);
      (cmd.aliases || []).forEach((a) => commands.set(a.toLowerCase(), cmd));
    } catch (err) {
      console.error(`Error cargando comando ${file}:`, err);
    }
  }
  console.log(`📦 Comandos cargados: ${[...new Set(commands.values())].map((c) => c.name).join(', ')}`);
}

loadCommands();

// ---------- Utilidades de mensaje ----------
function extractText(message) {
  if (!message) return '';
  const m = normalizeMessageContent(message);
  if (!m) return '';
  return (
    m.conversation ||
    (m.extendedTextMessage && m.extendedTextMessage.text) ||
    (m.imageMessage && m.imageMessage.caption) ||
    (m.videoMessage && m.videoMessage.caption) ||
    (m.documentMessage && m.documentMessage.caption) ||
    (m.buttonsResponseMessage && m.buttonsResponseMessage.selectedButtonId) ||
    (m.listResponseMessage &&
      m.listResponseMessage.singleSelectReply &&
      m.listResponseMessage.singleSelectReply.selectedRowId) ||
    (m.templateButtonReplyMessage && m.templateButtonReplyMessage.selectedId) ||
    ''
  );
}

function findPrefix(text) {
  return config.prefix.find((p) => text.startsWith(p)) || null;
}

// ---------- Handler principal ----------
async function handleMessage(sock, msg) {
  if (!msg || !msg.message) return;
  if (msg.key.remoteJid === 'status@broadcast') return;

  const from = msg.key.remoteJid;
  const isGroup = from.endsWith('@g.us');
  const fromMe = !!msg.key.fromMe;

  const senderJid = fromMe
    ? sock.user.id
    : isGroup
    ? msg.key.participant || msg.participant
    : from;

  const senderNumber = jidToNumber(senderJid);
  const text = extractText(msg.message).trim();
  if (!text) return;

  const prefix = findPrefix(text);
  if (!prefix) return;

  const body = text.slice(prefix.length).trim();
  if (!body) return;

  const args = body.split(/\s+/);
  const commandName = args.shift().toLowerCase();
  const command = commands.get(commandName);
  if (!command) return;

  const isOwner = fromMe || isOwnerNumber(senderNumber);
  const user = getUser(senderNumber);

  if (command.ownerOnly && !isOwner) {
    return sock.sendMessage(from, { text: '❌ Este comando es solo para el owner.' }, { quoted: msg });
  }
  if (command.premiumOnly && !isOwner && !user.premium) {
    return sock.sendMessage(from, { text: '💎 Este comando es solo para usuarios premium.' }, { quoted: msg });
  }
  if (command.groupOnly && !isGroup) {
    return sock.sendMessage(from, { text: '👥 Este comando solo funciona en grupos.' }, { quoted: msg });
  }

  try {
    await command.run({
      sock,
      msg,
      args,
      text: args.join(' '),
      from,
      isGroup,
      sender: senderJid,
      senderNumber,
      isOwner,
      user,
      prefix,
      commandName,
      commands,
      config,
    });
  } catch (err) {
    console.error(`Error ejecutando ${commandName}:`, err);
    await sock.sendMessage(from, { text: '⚠️ Ocurrió un error ejecutando el comando.' }, { quoted: msg });
  }
}

module.exports = { handleMessage, loadCommands, commands };
