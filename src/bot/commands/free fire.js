const COOLDOWN_MS = 10 * 1000;
const busy = new Set();
const last = new Map();

const num = (n) => (n === null || n === undefined || n === '' ? '-' : Number(n).toLocaleString('es'));

// El scraper (src/lib/stalkff.js) no venía en el código pegado: se carga solo si existe
function loadLib(name) {
  try {
    return require(`../../lib/${name}`);
  } catch (e) {
    if (e.code !== 'MODULE_NOT_FOUND') throw e;
    return null;
  }
}

function buildText(d) {
  const bio = String(d.signature || '').replace(/\r/g, '').replace(/\s*\n+\s*/g, ' · ').trim().slice(0, 300);
  const L = [];
  L.push('🔥 *FREE FIRE*');
  L.push(`${d.nickname}${bio ? ' — ' + bio : ''}`);
  L.push('');
  L.push('🎮 *CUENTA*');
  L.push(`• UID: ${d.uid}`);
  L.push(`• Servidor: ${d.server} (${d.region})`);
  L.push(`• Nivel: ${d.level}`);
  L.push(`• EXP: ${num(d.exp)}`);
  L.push(`• Me gusta: ${num(d.liked)}`);
  if (d.prime != null) L.push(`• Prime: Nivel ${d.prime}`);
  if (d.daysActive !== null && d.daysActive !== undefined) L.push(`• Activo: ${num(d.daysActive)} días`);
  L.push(`• Insignias: ${d.badges}`);
  L.push(`• Pase Élite: ${d.elitePass ? 'Activo' : 'Inactivo'}`);
  if (d.credit != null) L.push(`• Crédito: ${d.credit}`);
  if (d.language) L.push(`• Idioma: ${d.language}`);
  if (d.createdAt) L.push(`• Creada: ${d.createdAt}`);
  if (d.lastLogin) L.push(`• Último acceso: ${d.lastLogin}`);

  if (d.br && d.cs) {
    L.push('');
    L.push('🏆 *RANGO*');
    L.push(`• Battle Royale: ${d.br.tier} (${num(d.br.points)} puntos)`);
    L.push(`• Escuadra de Choque: ${d.cs.tier} (${num(d.cs.points)} puntos)`);
  }

  if (d.guild) {
    L.push('');
    L.push('🛡 *GREMIO*');
    L.push(`• Nombre: ${d.guild.name}`);
    L.push(`• Nivel: ${d.guild.level}`);
    L.push(`• Miembros: ${d.guild.members}/${d.guild.capacity}`);
    if (d.guild.captain) L.push(`• Líder: ${d.guild.captain.nickname} (Nv ${d.guild.captain.level})`);
  }

  const clothes = (d.items && d.items.clothes) || [];
  const weapons = (d.items && d.items.weapons) || [];
  if (d.pet || clothes.length || weapons.length) {
    L.push('');
    L.push('🎒 *COLECCIÓN*');
    if (d.pet) L.push(`• Mascota: ${d.pet.name} (Nv ${d.pet.level})${d.pet.selected ? ' · en uso' : ''}`);
    if (clothes.length || weapons.length) L.push(`• Equipado: ${clothes.length} prendas · ${weapons.length} skins de arma`);
    if (clothes.length) L.push(`• IDs de ropa: ${clothes.map((x) => '#' + x).join(' ')}`);
    if (weapons.length) L.push(`• IDs de armas: ${weapons.map((x) => '#' + x).join(' ')}`);
  }

  if (d.estimatedPrice != null) {
    L.push('');
    L.push(`◆ *Estimación aproximada:* Rp ${Number(d.estimatedPrice).toLocaleString('es')}`);
    L.push('_Fórmula aproximada (nivel, me gusta, insignias), no es un precio de mercado._');
  }
  return L.join('\n');
}

module.exports = {
  name: 'freefire',
  aliases: ['ff', 'garena'],
  description: 'Muestra el perfil público de una cuenta de Free Fire por UID',

  async run({ sock, msg, from, text, senderNumber, prefix, commandName }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });

    const lib = loadLib('stalkff');
    if (!lib || typeof lib.stalk !== 'function' || typeof lib.parseUid !== 'function') {
      return reply('⚠️ Falta el archivo src/lib/stalkff.js (el scraper de Free Fire). Debe exportar stalk(uid) y parseUid(texto).');
    }

    const input = String(text || '').trim().split(/\s+/)[0];
    if (!input) {
      return reply(`🔥 *Free Fire*\n\nEjemplo:\n${prefix}${commandName} 131069134\n\n_El UID es el ID numérico del perfil del juego. Solo muestra información pública._`);
    }

    const uid = lib.parseUid(input);
    if (!uid) return reply('❌ El UID debe ser solo números (de 5 a 15 dígitos).');

    if (busy.has(senderNumber)) return reply('⏳ Tu consulta anterior sigue en proceso, espera un momento.');
    const wait = COOLDOWN_MS - (Date.now() - (last.get(senderNumber) || 0));
    if (wait > 0) return reply(`⏳ Espera ${Math.ceil(wait / 1000)} segundos más.`);

    busy.add(senderNumber);
    last.set(senderNumber, Date.now());

    try {
      const d = await lib.stalk(uid);

      // Tarjeta de imagen (opcional: solo si existe src/lib/ffcard.js)
      const cardLib = loadLib('ffcard');
      if (cardLib && typeof cardLib.renderCard === 'function') {
        try {
          const card = await cardLib.renderCard(d);
          if (card) {
            await sock.sendMessage(
              from,
              { image: card, mimetype: 'image/png', caption: `🔥 *${d.nickname}* · UID ${d.uid}` },
              { quoted: msg }
            );
          }
        } catch (err) {
          console.error('[FREEFIRE] La tarjeta falló:', err.message);
        }
      }

      await sock.sendMessage(from, { text: buildText(d) }, { quoted: msg });
    } catch (err) {
      console.error('[FREEFIRE]', err);
      await reply(`❌ No se pudo consultar: ${err.message}`);
    } finally {
      busy.delete(senderNumber);
    }
  },
};
