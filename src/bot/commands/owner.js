module.exports = {
  name: 'owner',
  aliases: ['creador', 'dueño', 'dueno'],
  description: 'Envía el contacto del dueño del bot',

  async run({ sock, msg, from, config }) {
    if (!config.owner.length) {
      return sock.sendMessage(
        from,
        { text: '⚠️ No hay owner configurado. Revisa OWNER_NUMBER en el archivo .env' },
        { quoted: msg }
      );
    }

    const contacts = config.owner.map((number) => ({
      vcard:
`BEGIN:VCARD
VERSION:3.0
FN:${config.ownerName}
ORG:${config.botName};
TEL;type=CELL;type=VOICE;waid=${number}:+${number}
END:VCARD`,
    }));

    await sock.sendMessage(
      from,
      {
        contacts: {
          displayName: config.ownerName,
          contacts,
        },
      },
      { quoted: msg }
    );

    await sock.sendMessage(from, { text: `👑 Ese es el owner de *${config.botName}*.` });
  },
};
