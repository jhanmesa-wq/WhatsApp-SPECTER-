
// tabla.js - DEBUG: muestra error real en consola y en chat
const { generateWAMessageFromContent, proto } = require('@whiskeysockets/baileys');

module.exports = {
    name: 'tabla',
    aliases: ['tabla'],
    description: 'Muestra la tabla WA-BASE con boton verde - DEBUG',
    async run({ sock, msg, from, text, prefix, commandName, config }) {
        const chatId = from || msg?.key?.remoteJid || msg?.chat;

        // Esto siempre sale en Render, asi sabemos si el comando se ejecuta
        console.log('=== DEBUG TABLA INICIO ===');
        console.log('chatId:', chatId);
        console.log('from:', from);
        console.log('msg key:', msg?.key);
        console.log('sock existe?:', !!sock);

        try {
            const texto =
`ITEM          | DETAIL

Nama Bot      | SPECTER
Developer     | Tu Nombre
Telegram      | t.me/tu_usuario
Type          | Case
Verification  | True`;

            const content = {
                viewOnceMessage: {
                    message: {
                        interactiveMessage: proto.Message.InteractiveMessage.create({
                            body: proto.Message.InteractiveMessage.Body.create({
                                text: texto
                            }),
                            footer: proto.Message.InteractiveMessage.Footer.create({
                                text: "SPECTER BOT"
                            }),
                            header: proto.Message.InteractiveMessage.Header.create({
                                title: "WA-BASE",
                                hasMediaAttachment: false
                            }),
                            nativeFlowMessage: proto.Message.InteractiveMessage.NativeFlowMessage.create({
                                buttons: [
                                    {
                                        name: "cta_url",
                                        buttonParamsJson: JSON.stringify({
                                            display_text: "Visit GitHub",
                                            url: "https://github.com/jhanmesa-wq",
                                            merchant_url: "https://github.com/jhanmesa-wq"
                                        })
                                    },
                                    {
                                        name: "quick_reply",
                                        buttonParamsJson: JSON.stringify({
                                            display_text: ".menu",
                                            id: ".menu"
                                        })
                                    },
                                    {
                                        name: "quick_reply",
                                        buttonParamsJson: JSON.stringify({
                                            display_text: ".owner",
                                            id: ".owner"
                                        })
                                    }
                                ]
                            })
                        })
                    }
                }
            };

            console.log('DEBUG TABLA: generando mensaje...');
            const waMsg = generateWAMessageFromContent(chatId, content, {});
            console.log('DEBUG TABLA: mensaje generado, enviando...');

            await sock.relayMessage(chatId, waMsg.message, { messageId: waMsg.key.id });
            console.log('=== DEBUG TABLA: ENVIADO OK ===');

        } catch (e) {
            // ERROR REAL EN CONSOLA DE RENDER
            console.log('=== ERROR TABLA REAL ===');
            console.log('Mensaje:', e?.message);
            console.log('Stack:', e?.stack);
            console.log('Error completo:', JSON.stringify(e, null, 2));
            console.log('=== FIN ERROR TABLA ===');

            // ERROR REAL EN EL CHAT DE WHATSAPP
            try {
                await sock.sendMessage(chatId, {
                    text: `❌ ERROR REAL TABLA:\n\n` +
                          `Mensaje: ${e?.message}\n\n` +
                          `Stack:\n${(e?.stack || 'sin stack').slice(0, 1500)}\n\n` +
                          `chatId: ${chatId}\nfrom: ${from}`
                });
            } catch (e2) {
                console.log('TAMPOCO PUDO MANDAR EL ERROR AL CHAT:', e2?.message);
            }
        }
    }
};
console.log('=== TABLA.JS CARGADO ===');

module.exports = {
    name: 'tabla',
    async run({ sock, msg, from }) {
        console.log('=== TABLA EJECUTADO ===');

        // Esto es lo importante, mira estos 3 en Render
        const chatId1 = from;
        const chatId2 = msg?.key?.remoteJid;
        console.log('from:', chatId1);
        console.log('remoteJid:', chatId2);
        console.log('Mi numero (sock.user):', sock?.user?.id);
        console.log('¿Sock conectado?:', sock?.ws?.readyState); // 1 = conectado, 3 = cerrado

        const chatId = chatId2 || chatId1;
        console.log('Voy a mandar a:', chatId);

        try {
            console.log('Mando mensaje...');
            await sock.sendMessage(chatId, { text: '✅ SI TE LLEGO ESTO, YA SIRVE' });
            console.log('✅ SI SE MANDO');
        } catch (e) {
            console.log('❌ NO SE PUDO MANDAR:', e?.message);
            console.log('STACK:', e?.stack);
        }
    }
};
