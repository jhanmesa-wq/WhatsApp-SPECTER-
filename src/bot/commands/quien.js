const { jidToNumber } = require('../../utils/helpers');
const { getContext, resolveTargetFull } = require('../../utils/message');
const { getMeta, findParticipant } = require('../../utils/groups');

const list = (a) => (a && a.length ? a.join(', ') : '(ninguna)');

module.exports = {
  name: 'quien',
  aliases: ['whois', 'detectar'],
  description: 'Diagnóstico: muestra a quién detecta el bot (menciona o responde a alguien)',
  ownerOnly: true,
  mainOnly: true,

  async run({ sock, msg, from, text, rawSender, sender, isGroup }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });

    const ctx = getContext(msg.message) || {};
    const full = await resolveTargetFull(sock, msg, text, from).catch((e) => ({ error: e.message }));

    let line = '❌ No detecté a nadie (menciona a alguien, responde a su mensaje o escribe su número).';
    if (full && full.error) {
      line = `⚠️ Error: ${full.error}`;
    } else if (full) {
      let inGroup = 'n/a';
      let admin = 'n/a';
      if (isGroup) {
        try {
          const meta = await getMeta(sock, from);
          const p = findParticipant(meta, full.number);
          inGroup = p ? 'sí' : 'no';
          admin = p ? (p.admin ? 'sí' : 'no') : 'n/a';
        } catch {}
      }
      line =
`✅ *Detectado*
• Número usado: ${full.number}
• Número real: ${full.resolved ? 'sí (+' + full.number + ')' : 'no, WhatsApp lo oculta (se usa su ID)'}
• ID en el grupo: ${full.jid}
• Está en el grupo: ${inGroup}
• Es admin: ${admin}`;
    }

    return reply(
`🔎 *DIAGNÓSTICO*

• Menciones: ${list(ctx.mentionedJid)}
• Responde a: ${ctx.participant || '(no es respuesta)'}
• Tú (ID crudo): ${rawSender}
• Tú (número): ${jidToNumber(sender)}

${line}`
    );
  },
};
