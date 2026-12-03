const { registerUser } = require('../../utils/helpers');

module.exports = {
  name: 'register',
  aliases: ['registrar', 'reg'],
  description: 'Te registra: register nombre.edad',

  async run({ sock, msg, from, text, prefix, commandName, senderNumber }) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });

    const usage = `📝 *Registro*\n\nEjemplo:\n${prefix}${commandName} Juan.25\n\nFormato: nombre.edad`;
    const input = (text || '').trim();
    if (!input) return reply(usage);

    // nombre.edad (el nombre puede llevar espacios)
    const match = input.match(/^(.{2,25}?)\s*[.\-|,]\s*(\d{1,3})$/);
    if (!match) return reply(`❌ Formato incorrecto.\n\n${usage}`);

    const name = match[1].trim();
    const age = parseInt(match[2], 10);

    if (!/^[\p{L}\p{N} _'-]{2,25}$/u.test(name)) {
      return reply('❌ El nombre solo puede tener letras, números y espacios (de 2 a 25 caracteres).');
    }
    if (age < 5 || age > 99) return reply('❌ La edad debe estar entre 5 y 99.');

    const { existed, total } = registerUser(senderNumber, name, age);

    return reply(
      existed
        ? `✅ *Datos actualizados*\n\n👤 Nombre: ${name}\n🎂 Edad: ${age} años`
        : `✅ *Registro completado*\n\n👤 Nombre: ${name}\n🎂 Edad: ${age} años\n👥 Usuarios registrados: ${total}`
    );
  },
};
