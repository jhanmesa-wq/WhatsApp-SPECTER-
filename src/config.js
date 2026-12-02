require('dotenv').config();

const ownerNumber = String(process.env.OWNER_NUMBER || '').replace(/\D/g, '');

module.exports = {
  botName: process.env.BOT_NAME || 'SPECTER',

  // Prefijos aceptados
  prefix: ['.', '*', '/', '!', '#', ',', "'", ';', ':', '+'],

  // Dueño(s) del bot (solo dígitos). Puedes agregar más números al arreglo.
  owner: ownerNumber ? [ownerNumber] : [],
  ownerName: 'gatito',

  // ID del grupo oficial (ejemplo: 120363000000000000@g.us)
  GROUP_ID: process.env.GROUP_ID || '',

  // Web
  port: Number(process.env.PORT) || 3000,
  panelKey: process.env.PANEL_KEY || '',

  // Carpeta donde se guarda la sesión de WhatsApp
  sessionDir: 'sessions',
};
