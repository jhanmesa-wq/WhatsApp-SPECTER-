const fs = require('fs');
const path = require('path');
const config = require('../config');
const { jidToNumber, isOwnerNumber, getUser, getGroup } = require('../utils/helpers');
const { extractText, getSenderJid, getRawSender, ensureSenderKnown } = require('../utils/message');
const { getMeta, isAdminOf, isBotAdmin: botIsAdmin } = require('../utils/groups');

// ---------- Utilidades de tiempo ----------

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

// ---------- Handler principal ----------
async function handleMessage(sock, msg) {
  if (!msg || !msg.message) return;
  if (msg.key.remoteJid === 'status@broadcast') return;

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

  if (isGroup && getGroup(from).botEnabled === false && command.name !== 'bot') return;

  const isOwner = (fromMe && !sock.isSubBot) || isOwnerNumber(senderNumber);
  const user = getUser(senderNumber);

  if (onCooldown(senderNumber, isOwner)) return;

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
        return send({ text: '🤖 Este comando solo funciona en el bot principal.' });
      }

      if (command.ownerOnly && !isOwner) {
        return send({ text: '❌ Este comando es solo para el owner.' });
      }

      if (command.premiumOnly && !isOwner && !user.premium) {
        return send({ text: '💎 Este comando es solo para usuarios premium.' });
      }

      if (command.groupOnly && !isGroup) {
        return send({ text: '👥 Este comando solo funciona en grupos.' });
      }

      if (command.adminOnly && !isAdmin && !isOwner) {
        return send({ text: '🛡️ Este comando es solo para admins del grupo.' });
      }

      if (command.botAdminOnly && !isBotAdmin) {
        return send({ text: '⚠️ Necesito ser admin del grupo para hacer eso.' });
      }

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
}

module.exports = { handleMessage, loadCommands, commands };
