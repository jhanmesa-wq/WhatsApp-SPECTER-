require('dotenv').config();

const ownerNumber = String(process.env.OWNER_NUMBER || '').replace(/\D/g, '');

module.exports = {
  botName: process.env.BOT_NAME || 'SPECTER',

  // Prefijos aceptados
  prefix: ['.', '*', '/', '!', '#', ',', "'", ';', ':', '+'],

  // Dueño(s) del bot (solo dígitos). Puedes agregar más números al arreglo.
  owner: ownerNumber ? [ownerNumber] : [],
  ownerName: 'Owner',

  // ID del grupo oficial (ejemplo: 120363000000000000@g.us)
  GROUP_ID: process.env.GROUP_ID || '',

  // Web
  port: Number(process.env.PORT) || 3000,
  panelKey: process.env.PANEL_KEY || '',

  // Carpeta donde se guarda la sesión de WhatsApp (en Render: /data/sessions con Disk)
  sessionDir: process.env.SESSION_DIR || 'sessions',

  // Calentamiento: tras conectar, el bot no hace tareas "pesadas" por su cuenta durante este tiempo
  warmup: {
    // Tiempo sin descargar media de "ver una vez" desde que el bot conecta (10 minutos)
    viewOnceMs: 10 * 60 * 1000,
    // Pausa aleatoria antes de cada descarga, ya pasado el calentamiento (ms)
    viewOnceJitter: [2000, 7000],
  },

  // Comportamiento "humano"
  human: {
    // Mensajes más viejos que esto (segundos) se ignoran, para no responder el historial al reconectar
    maxMessageAgeSec: 30,
    // Tiempo mínimo entre comandos del mismo usuario (ms). El owner no tiene límite.
    userCooldownMs: 3000,
    // Pausa antes de empezar a "escribir" (ms)
    readDelay: [600, 1800],
    // Velocidad de escritura simulada (ms por carácter) y límites de la pausa total
    typingPerChar: [25, 55],
    typingMin: 700,
    typingMax: 4000,
    // Separación mínima entre respuestas del bot (ms)
    queueGap: [900, 2200],
  },

  // Límites para pedir códigos de vinculación
  pairing: {
    cooldownMs: 60 * 1000,        // 1 código por minuto
    maxPerHour: 5,
    readyDelay: [2500, 4500],     // espera tras abrir el socket antes de pedir el código
  },
};
