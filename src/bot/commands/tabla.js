// tabla.js - Comando .tabla para SPECTER
// Igual que .snake, .menu, etc.

const { sendButtons, quickReply, ctaUrl } = require('baileys-buttons');

module.exports = {
  name: 'tabla',
  alias: ['tabla'],
  desc: 'Muestra la tabla WA-BASE con boton verde',
  category: 'menu',

  async run(sock, m, args) {
    await sendButtons(sock, m.chat, {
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
        ctaUrl("Visit GitHub", "https://github.com/tu-usuario"),

        // BOTONES GRISES
        quickReply(".menu", ".menu"),
        quickReply(".precios", ".precios"),
        quickReply(".owner", ".owner"),
      ]
    });
  }
};
