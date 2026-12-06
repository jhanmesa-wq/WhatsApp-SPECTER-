const config = require('../../config');

const COOLDOWN_MS = 15 * 1000;
const NAME_RE = /^[A-Za-z0-9_.-]{1,100}$/;
const BRANCH_RE = /^[A-Za-z0-9_.\/-]{1,120}$/;

const busy = new Set();
const last = new Map();

// Acepta: usuario repo rama  |  link del repo  |  link del repo + rama
function parseTarget(args) {
  const first = args[0] || '';

  if (/github\.com/i.test(first)) {
    const m = first.match(/github\.com\/([^\/\s]+)\/([^\/\s#?]+)(?:\/tree\/([^\/\s?#]+))?/i);
    if (!m) return null;
    return {
      user: m[1],
      repo: m[2].replace(/\.git$/i, ''),
      branch: args[1] || (m[3] ? decodeURIComponent(m[3]) : ''),
    };
  }

  return { user: first, repo: args[1] || '', branch: args[2] || '' };
}

function githubHeaders() {
  const h = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'specter-whatsapp-bot',
  };
  if (config.github.token) h.Authorization = `Bearer ${config.github.token}`;
  return h;
}

module.exports = {
  name: 'githup',
  aliases: ['gh', 'git', 'github', 'githubdl', 'gitdl', 'gitclone'],
  description: 'Descarga un repositorio de GitHub como ZIP',

  async run({ sock, msg, from, args, senderNumber, prefix, commandName }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });
    const react = (emoji) => sock.sendMessage(from, { react: { text: emoji, key: msg.key } });

    const target = args.length ? parseTarget(args) : null;

    if (!target || !target.user) {
      return reply(
`⚠️ *CÓMO USAR*

> \`${prefix}${commandName} <usuario> <repo> <rama>\`

> Ejemplos:
> \`${prefix}${commandName} WhiskeySockets Baileys\`
> \`${prefix}${commandName} WhiskeySockets Baileys master\`
> \`${prefix}${commandName} https://github.com/usuario/repo\`

Si no indicas la rama, uso la principal del repositorio.`
      );
    }

    if (!target.repo) return reply('❌ *Falta el repositorio*\n\n> Escribe el nombre del repositorio.');

    if (!NAME_RE.test(target.user) || !NAME_RE.test(target.repo)) {
      return reply('❌ El usuario o el repositorio tienen caracteres no válidos.');
    }
    if (target.branch && (!BRANCH_RE.test(target.branch) || target.branch.includes('..'))) {
      return reply('❌ El nombre de la rama no es válido.');
    }

    if (busy.has(senderNumber)) return reply('⏳ Tu descarga anterior sigue en proceso, espera un momento.');
    const wait = COOLDOWN_MS - (Date.now() - (last.get(senderNumber) || 0));
    if (wait > 0) return reply(`⏳ Espera ${Math.ceil(wait / 1000)} segundos más.`);

    busy.add(senderNumber);
    last.set(senderNumber, Date.now());
    await react('⏳');

    // En segundo plano para no bloquear la cola de comandos
    (async () => {
      try {
        // 1) Datos del repositorio
        const res = await fetch(`https://api.github.com/repos/${target.user}/${target.repo}`, {
          headers: githubHeaders(),
          signal: AbortSignal.timeout(20000),
        });

        if (res.status === 404) {
          await react('❌');
          return reply(`❌ *Repositorio no encontrado*\n\n> \`${target.user}/${target.repo}\` no existe o es privado.`);
        }
        if (res.status === 403 || res.status === 429) {
          await react('❌');
          return reply('⚠️ GitHub limitó las consultas por ahora. Intenta en unos minutos (o configura GITHUB_TOKEN).');
        }
        if (!res.ok) throw new Error(`GitHub respondió HTTP ${res.status}.`);

        const repoData = await res.json().catch(() => null);
        if (!repoData) throw new Error('GitHub no devolvió datos válidos.');

        const full = repoData.full_name || `${target.user}/${target.repo}`;
        const defaultBranch = repoData.default_branch || 'main';
        const branch = target.branch || defaultBranch;

        // 2) Tamaño aproximado (GitHub lo da en KB)
        const sizeMb = (Number(repoData.size) || 0) / 1024;
        if (sizeMb > config.github.maxMb) {
          await react('❌');
          return reply(`❌ El repositorio es demasiado grande (${sizeMb.toFixed(0)} MB). El máximo es ${config.github.maxMb} MB.`);
        }

        // 3) Confirma que la rama existe antes de enviar
        const zipUrl = `https://github.com/${full}/archive/refs/heads/${branch}.zip`;
        const head = await fetch(zipUrl, {
          method: 'HEAD',
          redirect: 'follow',
          signal: AbortSignal.timeout(20000),
        }).catch(() => null);

        if (!head || !head.ok) {
          await react('❌');
          return reply(`❌ *Rama no encontrada*\n\n> La rama \`${branch}\` no existe.\n> Rama principal: \`${defaultBranch}\``);
        }

        const length = Number(head.headers.get('content-length') || 0);
        if (length > config.github.maxMb * 1024 * 1024) {
          await react('❌');
          return reply(`❌ El ZIP es demasiado grande. El máximo es ${config.github.maxMb} MB.`);
        }

        // 4) Envío
        const safeName = `${repoData.name || target.repo} - ${branch}`.replace(/[^\w.\- ]/g, '_').slice(0, 100);
        const caption =
`📦 *${full}*
${repoData.description ? `📝 ${String(repoData.description).slice(0, 200)}\n` : ''}🌿 Rama: ${branch}
⭐ Estrellas: ${repoData.stargazers_count ?? 0}
📏 Tamaño aprox.: ${sizeMb < 1 ? '< 1' : sizeMb.toFixed(1)} MB`;

        await sock.sendMessage(
          from,
          { document: { url: zipUrl }, mimetype: 'application/zip', fileName: `${safeName}.zip`, caption },
          { quoted: msg }
        );

        await react('✅');
      } catch (err) {
        console.error('[GITHUP]', err);
        await react('❌');
        await reply(`⚠️ No se pudo descargar el repositorio:\n${err.message || err}`);
      } finally {
        busy.delete(senderNumber);
      }
    })();
  },
};
