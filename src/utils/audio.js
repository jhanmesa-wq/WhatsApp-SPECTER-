const fs = require('fs');
const path = require('path');
const { runFfmpeg, makeTmpDir } = require('./sticker');

// Convierte cualquier audio a nota de voz (ogg/opus). "filter" es un filtro opcional de ffmpeg.
async function toVoiceNote(buffer, filter = null, maxSec = 60) {
  const dir = makeTmpDir();
  const input = path.join(dir, 'in.bin');
  const output = path.join(dir, 'out.ogg');
  fs.writeFileSync(input, buffer);

  try {
    const args = ['-i', input, '-vn', '-t', String(maxSec)];
    if (filter) args.push('-af', filter);
    args.push('-c:a', 'libopus', '-b:a', '48k', '-ar', '48000', '-ac', '1', output);
    await runFfmpeg(args, 60000);
    return fs.readFileSync(output);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

module.exports = { toVoiceNote };
