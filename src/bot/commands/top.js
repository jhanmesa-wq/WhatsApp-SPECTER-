const E = require('../../utils/economy');
const { getUser, numberToJid, canon } = require('../../utils/helpers');
const MEDALS = ['🥇', '🥈', '🥉'];

module.exports = {
  name: 'top',
  aliases: ['ranking', 'ricos', 'leaderboard'],
  description: 'Los 10 usuarios con más soles',

  async run({ sock, msg, from, senderNumber }) {
    const list = E.ranking();
    if (!list.length) {
      return sock.sendMessage(from, { text: '📊 Todavía nadie tiene dinero. Empieza con *.dayli*.' }, { quoted: msg });
    }

    const mentions = [];
    const label = (number) => {
      const u = getUser(number);
      if (u.registered && u.name) return `*${u.name}*`;
      mentions.push(numberToJid(number));
      return `@${number}`;
    };

    const top = list.slice(0, 10);
    const lines = top.map((x, i) => `${MEDALS[i] || `${i + 1}.`} ${label(x.number)} — ${E.money(x.total)}`);

    // Si quien lo pide no está en el top 10, se muestra su posición
    const me = canon(senderNumber);
    const mine = list.findIndex((x) => canon(x.number) === me);
    let extra = '';
    if (mine >= 10) extra = `\n\n📍 Tu posición: #${mine + 1} — ${E.money(list[mine].total)}`;

    return sock.sendMessage(
      from,
      { text: `🏆 *TOP SOLES*\n_(cartera + banco)_\n\n${lines.join('\n')}${extra}`, mentions },
      { quoted: msg }
    );
  },
};
