const baileys = require('@whiskeysockets/baileys');

let version = 'desconocida';
try {
  version = require('@whiskeysockets/baileys/package.json').version;
} catch {}

const { proto } = baileys;

const estado = 'groupStatusMessageV2' in proto.Message.prototype;
const sticker = 'messageAssociation' in proto.MessageContextInfo.prototype;

console.log('Baileys instalado:', version);
console.log('.estado (groupStatusMessageV2):', estado ? 'SÍ soportado' : 'NO soportado');
console.log('Reacción con sticker (messageAssociation):', sticker ? 'SÍ soportado' : 'NO soportado');
