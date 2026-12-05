
// tabla.js - Comando .tabla para SPECTER
// Misma estructura que snake.js

const { sendButtons, quickReply, ctaUrl } = require('baileys-buttons');

module.exports = {
    name: 'tabla',
    aliases: ['tabla'],
    description: 'Muestra la tabla WA-BASE con boton verde',
    async run({ sock, msg, from, text, prefix, commandName, config }) {
        const m = msg;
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
                // 1 - BOTON VERDE
                ctaUrl("Visit GitHub", "https://github.com/jhanmesa-wq"),
                // 2 y 3 - BOTONES GRISES, maximo 3 en total
                quickReply(".menu", ".menu"),
                quickReply(".owner", ".owner"),
            ]
        });
    }
};
