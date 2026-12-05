const { assertPublicUrl } = require('../../utils/safeFetch');

const API = 'https://api.nexray.eu.cc/stalker/freefire';
const COOLDOWN_MS = 10 * 1000;

const busy = new Set();
const last = new Map();

// Valores vacíos, 0 o false se muestran como "-"
const dash = (v) => (v ? String(v) : '-');
const lang = (v) => (typeof v === 'string' && v ? v.replace('Language_', '') : '-');
const mode = (v) => (typeof v === 'string' && v ? v.replace('ModePrefer_', '') : '-');
const guildName = (v) => (typeof v === 'string' && v && v !== 'None' ? v : 'Sin gremio');

function buildCaption(r) {
  const L = [];
  L.push('🔥 *FREE FIRE - INFO DEL PERFIL* 🔥');
  L.push('');
  L.push(`¡Hola! Este es el resultado de la búsqueda del perfil con UID *${dash(r.uid)}*:`);
  L.push('');
  L.push('👤 *INFO BÁSICA*');
  L.push(`  - Nombre: *${dash(r.name)}*`);
  L.push(`  - Nivel: ${dash(r.level)} (EXP: ${dash(r.exp)})`);
  L.push(`  - Región: ${dash(r.region)}`);
  L.push(`  - Me gusta: ${dash(r.likes)} ❤️`);
  L.push(`  - Puntaje de crédito: ${dash(r.credit_score)}`);
  L.push(`  - Bio: ${dash(r.signature)}`);
  L.push('');
  L.push('🏆 *RANKING Y ACTIVIDAD*');
  L.push(`  - Puntos BR: ${dash(r.br_rank_point)} (Máx: ${dash(r.br_max_rank)})`);
  L.push(`  - Puntos CS: ${dash(r.cs_rank_point)} (Máx: ${dash(r.cs_max_rank)})`);
  L.push(`  - ID de temporada: ${dash(r.season_id)}`);
  L.push(`  - Cuenta creada: ${dash(r.created_at)}`);
  L.push(`  - Último acceso: ${dash(r.last_login)}`);
  L.push('');
  L.push('🛡️ *INFO DEL GREMIO*');

  const gname = guildName(r.guild_name);
  L.push(`  - Nombre del gremio: ${gname}`);
  if (gname !== 'Sin gremio') {
    L.push(`  - Nivel del gremio: ${dash(r.guild_level)}`);
    L.push(`  - Miembros: ${dash(r.guild_member)}/${dash(r.guild_capacity)}`);
    L.push(`  - Líder del gremio: ${dash(r.guild_leader_name)} (UID: ${dash(r.guild_leader_uid)})`);
  }
  L.push('');
  L.push('🐾 *INFO DE LA MASCOTA*');
  L.push(`  - Nivel de mascota: ${dash(r.pet_level)}`);
  L.push(`  - EXP de mascota: ${dash(r.pet_exp)}`);
  L.push('');
  L.push('🔧 *OTROS*');
  L.push(`  - Idioma: ${lang(r.language)}`);
  L.push(`  - Modo favorito: ${mode(r.mode_prefer)}`);
  L.push('');
  L.push('¿Qué tal el perfil? ¡Compártelo con tus amigos! 🚀');
  return L.join('\n');
}

module.exports = {
  name: 'freefire',
  aliases: ['ff', 'garena', 'ffstalk', 'freefireid', 'stalkff'],
  description: 'Muestra el perfil público de una cuenta de Free Fire por UID',

  async run({ sock, msg, from, text, senderNumber, prefix, commandName }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });
    const react = (emoji) => sock.sendMessage(from, { react: { text: emoji, key: msg.key } });

    const uid = String(text || '').trim().split(/\s+/)[0];
    if (!uid) {
      return reply(
        `❌ *¡Oye, no pusiste el ID de Free Fire!*\n\nTienes que escribir el UID del jugador que quieres consultar.\n\nEjemplo: \`${prefix}${commandName} 470699855\``
      );
    }
    if (!/^\d{5,15}$/.test(uid)) return reply('❌ El UID debe ser solo números (de 5 a 15 dígitos).');

    if (busy.has(senderNumber)) return reply('⏳ Tu consulta anterior sigue en proceso, espera un momento.');
    const wait = COOLDOWN_MS - (Date.now() - (last.get(senderNumber) || 0));
    if (wait > 0) return reply(`⏳ Espera ${Math.ceil(wait / 1000)} segundos más.`);

    busy.add(senderNumber);
    last.set(senderNumber, Date.now());
    await react('⏳');

    // En segundo plano para no bloquear la cola de comandos
    (async () => {
      try {
        const api = new URL(API);
        api.searchParams.set('uid', uid);

        let data = null;
        try {
          const res = await fetch(api, {
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
            signal: AbortSignal.timeout(40000),
          });
          if (res.ok) data = await res.json().catch(() => null);
        } catch (err) {
          console.error('[FREEFIRE] La API no respondió:', err.message);
          await react('☢️');
          return reply(
            '😔 *Hubo un problema en nuestro sistema.*\n\nNo pude traer los datos del servidor de Free Fire. Inténtalo de nuevo en un rato.'
          );
        }

        if (!data || !data.status || !data.result) {
          await react('❌');
          return reply(
            `⚠️ *¡Búsqueda fallida!*\n\nID *${uid}* no encontrado o la API está fallando. Asegúrate de que el ID que pusiste sea correcto.`
          );
        }

        const r = data.result;
        const caption = buildCaption(r);

        // Con la imagen del banner si es un link válido; si falla, solo texto
        const banner = typeof r.banner_image === 'string' ? r.banner_image : '';
        let sent = false;
        if (/^https?:\/\//i.test(banner)) {
          try {
            await assertPublicUrl(banner);
            await sock.sendMessage(from, { image: { url: banner }, caption }, { quoted: msg });
            sent = true;
          } catch (err) {
            console.error('[FREEFIRE] No pude enviar el banner:', err.message);
          }
        }
        if (!sent) await reply(caption);

        await react('✅');
      } catch (err) {
        console.error('[FREEFIRE]', err);
        await react('❌');
        await reply(`❌ No se pudo consultar: ${err.message}`);
      } finally {
        busy.delete(senderNumber);
      }
    })();
  },
};
