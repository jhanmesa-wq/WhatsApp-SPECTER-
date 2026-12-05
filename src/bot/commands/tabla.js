// tabla.js - Comando .tabla para SPECTER
// Misma estructura que snake.js

const { sendButtons, quickReply, ctaUrl } = require('baileys-buttons');

module.exports = {
    name: 'tabla',
    aliases: ['tabla'],
    description: 'Muestra la tabla WA-BASE con boton verde',
    async run({ sock, msg, from, text, prefix, commandName, config }) {
        const m = msg;
        // FIX 1: en tu estructura nueva el chat es `from`, no `m.chat`
        const chatId = from || msg?.key?.remoteJid || msg?.chat;
        m.chat = chatId;

        await sendButtons(sock, chatId, {
            title: "WA-BASE",
            body:
`ITEM          | DETAIL

Nama Bot      | SPECTER
Developer     | Tu Nombre
Telegram      | t.me/tu_usuario
Type          | Case
Verification  | True`,
            footer: "SPECTER BOT",
            buttons: [
                // BOTON VERDE - va primero si o si
                ctaUrl("Visit GitHub", "https://github.com/jhanmesa-wq"),
                // BOTONES GRISES
                quickReply(".menu", ".menu"),
                quickReply(".precios", ".precios"),
                quickReply(".owner", ".owner"),
            ]
        });
    }
};
