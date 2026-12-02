import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { startBot, requestPairingCode, getStatus, logout } from './src/bot/connection.js';
import { cleanNumber } from './src/utils/helpers.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Estado actual del bot
app.get('/api/status', (req, res) => {
  res.json(getStatus());
});

// Solicitar código de vinculación
app.post('/api/pair', async (req, res) => {
  try {
    const number = cleanNumber(req.body?.number);
    if (!number || number.length < 8 || number.length > 15) {
      return res.status(400).json({
        ok: false,
        error: 'Número inválido. Usa código de país y solo dígitos (ej: 521234567890).'
      });
    }
    const code = await requestPairingCode(number);
    res.json({ ok: true, code });
  } catch (err) {
    console.error('[PAIR] Error:', err);
    res.status(500).json({ ok: false, error: err.message || 'No se pudo generar el código.' });
  }
});

// Cerrar sesión y borrar credenciales
app.post('/api/logout', async (req, res) => {
  try {
    await logout();
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`[WEB] Panel en http://localhost:${PORT}`);
});

startBot().catch((err) => console.error('[BOT] Error al iniciar:', err));
