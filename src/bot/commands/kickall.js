const { isOwnerNumber, jidToNumber } = require('../../utils/helpers');
const { getMeta, invalidate, participantNumbers } = require('../../utils/groups');
const { setQuiet, clearQuiet } = require('../../utils/quiet');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = (min, max) => Math.floor(min + Math.random() * (max - min + 1));

const pending = new Map(); // "grupo:numero" -> { at }
const running = new Set();

// Todos los miembros que NO son admin, ni owner, ni el bot
async function computeTargets(sock, groupJid) {
  const meta = await getMeta(sock, groupJid, true);
  const botNums = [sock.user && sock.user.id, sock.user && sock.user.lid].filter(Boolean).map(jidToNumber);

  return (meta.participants || []).filter((p) => {
    if (p.admin) return false;
    const nums = participantNumbers(p);
    if (nums.some((n) => botNums.includes(n))) return false;
    if (nums.some((n) => isOwnerNumber(n))) return false;
    return true;
  });
}

module.exports = {
  name: 'kickall',
  aliases: ['kicksemua', 'ratain', 'expulsartodos'],
  description: 'Expulsa a todos los miembros que no son admin (pide confirmación)',
  groupOnly: true,
  adminOnly: true,
  botAdminOnly: true,
  mainOnly: true,

  async run({ sock, msg, from, args, senderNumber, isAdmin, prefix, commandName, config }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });
    const cfg = config.kickall;
    const key = `${from}:${senderNumber}`;

    // Un comando que saca a todos no se ejecuta con un permiso prestado:
    // quien lo usa tiene que ser admin real del grupo (ser owner del bot no basta).
    if (!isAdmin) {
      return reply('⛔ Para usar este comando debes ser *admin de este grupo*. Ser owner del bot no es suficiente.');
    }

    if (running.has(from)) return reply('⏳ Ya hay una expulsión en curso en este grupo.');

    // Limpia confirmaciones vencidas
    const now = Date.now();
    for (const [k, v] of pending) if (now - v.at > cfg.confirmMs) pending.delete(k);

    const confirming = ['confirmar', 'confirm', 'si', 'sí'].includes((args[0] || '').toLowerCase());

    // ----- Paso 1: avisar y pedir confirmación -----
    if (!confirming) {
      const targets = await computeTargets(sock, from);
      if (!targets.length) return reply('ℹ️ No hay miembros no admin que se puedan expulsar.');

      pending.set(key, { at: now });
      const secs = Math.round(cfg.confirmMs / 1000);
      const total = Math.min(targets.length, cfg.max);

      return reply(
        `⚠️ *EXPULSAR A TODOS*\n\n` +
        `Se expulsará a *${total}* miembro${total === 1 ? '' : 's'} (todos los que no son admin).\n` +
        `Esto no se puede deshacer.\n\n` +
        `Para continuar escribe, en menos de ${secs} segundos:\n${prefix}${commandName} confirmar`
      );
    }

    // ----- Paso 2: confirmado -----
    const p = pending.get(key);
    if (!p || now - p.at > cfg.confirmMs) {
      pending.delete(key);
      return reply(`⌛ No hay una confirmación pendiente o ya venció. Escribe primero ${prefix}${commandName}`);
    }
    pending.delete(key);

    const targets = (await computeTargets(sock, from)).slice(0, cfg.max);
    if (!targets.length) return reply('ℹ️ No hay miembros no admin que se puedan expulsar.');

    running.add(from);
    const batches = Math.ceil(targets.length / cfg.batchSize);
    const avgPause = (cfg.pauseMs[0] + cfg.pauseMs[1]) / 2;
    setQuiet(from, batches * (avgPause + 2000) + 60000);

    await reply(`⏳ Expulsando a *${targets.length}* miembros en tandas de ${cfg.batchSize}. Puede tardar unos minutos.`);

    // En segundo plano para no bloquear la cola de comandos
    (async () => {
      let ok = 0;
      let fail = 0;
      let failedBatches = 0;

      try {
        for (let i = 0; i < targets.length; i += cfg.batchSize) {
          const batch = targets.slice(i, i + cfg.batchSize);

          try {
            const res = await sock.groupParticipantsUpdate(from, batch.map((x) => x.id), 'remove');
            for (const r of res || []) {
              if (String(r.status) === '200') ok += 1;
              else fail += 1;
            }
            failedBatches = 0;
          } catch (err) {
            console.error('[KICKALL] Tanda fallida:', err.message);
            fail += batch.length;
            failedBatches += 1;
            if (failedBatches >= 3) break; // WhatsApp está rechazando: se detiene
          }

          if (i + cfg.batchSize < targets.length) await sleep(rand(cfg.pauseMs[0], cfg.pauseMs[1]));
        }
      } finally {
        running.delete(from);
        invalidate(from);
        setQuiet(from, 20000); // los últimos eventos todavía están llegando
        setTimeout(() => clearQuiet(from), 20000);
      }

      const rest = targets.length - ok - fail;
      await sock
        .sendMessage(from, {
          text:
            `✅ *Listo*\n\nExpulsados: ${ok}` +
            (fail ? `\nNo se pudo: ${fail}` : '') +
            (rest > 0 ? `\nSin procesar: ${rest} (WhatsApp rechazó las últimas tandas, espera un rato y repite)` : ''),
        })
        .catch(() => {});
    })();
  },
};
