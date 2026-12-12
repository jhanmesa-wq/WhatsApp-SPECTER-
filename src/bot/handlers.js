
const fs = require('fs');
const path = require('path');
const config = require('../config');
const { jidToNumber, isOwnerNumber, getUser } = require('../utils/helpers');
const { extractText, getSenderJid, getRawSender, ensureSenderKnown } = require('../utils/message');
const { getMeta, isAdminOf, isBotAdmin: botIsAdmin } = require('../utils/groups');

// ---------- Utilidades de tiempo ----------
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const rand = (min, max) => Math.floor(min + Math.random() * (max - min + 1));
const BOOT_TIME = Math.floor(Date.now() / 1000);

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

function findPrefix(text) {
  return config.prefix.find((p) => text.startsWith(p)) || null;
}

// ---------- Cola de respuestas ----------
let queue = Promise.resolve();
let lastRunAt = 0;

function enqueue(task) {
  const next = queue.then(async () => {
    const gap = rand(config.human.queueGap[0], config.human.queueGap[1]);
    const wait = gap - (Date.now() - lastRunAt);

    if (wait > 0) await sleep(wait);

    try {
      await task();
    } finally {
      lastRunAt = Date.now();
    }
  });

  queue = next.catch(() => {});
  return next;
}

// ---------- Cooldown por usuario ----------
const lastCommandAt = new Map();

function onCooldown(number, isOwner) {
  if (isOwner) return false;

  const now = Date.now();
  const last = lastCommandAt.get(number) || 0;

  if (now - last < config.human.userCooldownMs) return true;

  lastCommandAt.set(number, now);

  if (lastCommandAt.size > 500) {
    for (const [key, time] of lastCommandAt) {
      if (now - time > 60000) lastCommandAt.delete(key);
    }
  }

  return false;
}

// ---------- Simulación de comportamiento humano ----------
async function simulateHuman(sock, msg, from, replyLength) {
  const h = config.human;

  try {
    await sleep(rand(h.readDelay[0], h.readDelay[1]));
    await sock.readMessages([msg.key]);

    await sleep(rand(300, 900));
    await sock.sendPresenceUpdate('composing', from);

    const perChar = rand(h.typingPerChar[0], h.typingPerChar[1]);
    const typing = Math.min(
      Math.max(replyLength * perChar, h.typingMin),
      h.typingMax
    );

    await sleep(typing);

    await sock.sendPresenceUpdate('paused', from);
    await sleep(rand(150, 500));

  } catch (err) {
    console.error('[HUMAN] Error de presencia:', err.message);
  }
}

// ---------- Handler principal ----------
async function handleMessage(sock, msg) {
  if (!msg || !msg.message) return;
  if (msg.key.remoteJid === 'status@broadcast') return;

  const ts = Number(msg.messageTimestamp) || 0;

  if (ts && BOOT_TIME - ts > config.human.maxMessageAgeSec) return;
  if (ts && Math.floor(Date.now() / 1000) - ts > config.human.maxMessageAgeSec) return;

  const from = msg.key.remoteJid;
  const isGroup = from.endsWith('@g.us');
  const fromMe = !!msg.key.fromMe;

  await ensureSenderKnown(sock, msg);

  const senderJid = getSenderJid(sock, msg);
  const rawSender = getRawSender(sock, msg);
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

  const isOwner = (fromMe && !sock.isSubBot) || isOwnerNumber(senderNumber);
  const user = getUser(senderNumber);

  if (onCooldown(senderNumber, isOwner)) return;

  // ---------- Cola de comandos ----------
  return enqueue(async () => {
    const send = (content) =>
      sock.sendMessage(from, content, { quoted: msg });

    try {
      // Datos del grupo
      let groupMeta = null;
      let isAdmin = false;
      let isBotAdmin = false;

      if (isGroup && (command.groupOnly || command.adminOnly || command.botAdminOnly)) {
        try {
          groupMeta = await getMeta(sock, from);
          isAdmin = isAdminOf(groupMeta, [rawSender, senderJid]);
          isBotAdmin = botIsAdmin(groupMeta, sock);
        } catch (err) {
          console.error('[GROUP] Error leyendo datos del grupo:', err);
        }
      }

      // Permisos
      if (command.mainOnly && sock.isSubBot) {
        await simulateHuman(sock, msg, from, 40);
        return send({ text: '🤖 Este comando solo funciona en el bot principal.' });
      }

      if (command.ownerOnly && !isOwner) {
        await simulateHuman(sock, msg, from, 35);
        return send({ text: '❌ Este comando es solo para el owner.' });
      }

      if (command.premiumOnly && !isOwner && !user.premium) {
        await simulateHuman(sock, msg, from, 40);
        return send({ text: '💎 Este comando es solo para usuarios premium.' });
      }

      if (command.groupOnly && !isGroup) {
        await simulateHuman(sock, msg, from, 38);
        return send({ text: '👥 Este comando solo funciona en grupos.' });
      }

      if (command.adminOnly && !isAdmin && !isOwner) {
        await simulateHuman(sock, msg, from, 38);
        return send({ text: '🛡️ Este comando es solo para admins del grupo.' });
      }

      if (command.botAdminOnly && !isBotAdmin) {
        await simulateHuman(sock, msg, from, 40);
        return send({ text: '⚠️ Necesito ser admin del grupo para hacer eso.' });
      }

      const estimatedLength = command.name === 'menu' ? 220 : 60;
      await simulateHuman(sock, msg, from, estimatedLength);

      // ---------- Ejecutar comando ----------
      await command.run({
        sock,
        msg,
        args,
        text: args.join(' '),
        from,
        isGroup,
        sender: senderJid,
        rawSender,
        senderNumber,
        isOwner,
        isAdmin,
        isBotAdmin,
        groupMeta,
        user,
        prefix,
        commandName,
        commands,
        config,
      });

    } catch (err) {
      console.error('\n❌ ERROR EJECUTANDO COMANDO:', commandName);
      console.error('Mensaje:', err.message);
      console.error('Stack:', err.stack);
      console.error('====================================');

      await send({
        text: `⚠️ Error ejecutando ${commandName}.\nRevisa los logs de Render para conocer la causa.`
      }).catch((sendError) => {
        console.error('[HANDLER] No se pudo enviar el error:', sendError.message);
      });
    }
  });
}

module.exports = { handleMessage, loadCommands, commands };

