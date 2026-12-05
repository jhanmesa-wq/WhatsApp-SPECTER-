'use strict';

const crypto = require('crypto');

// ============================================================
// ⚠️ AQUÍ PEGAS TU SNAKE_HTML COMPLETO TAL CUAL, SIN TOCARLO
// Desde: const SNAKE_HTML = `<!DOCTYPE html>
// Hasta: </html>`;
// No le quites ni una línea, ni el CSS, ni el JS del juego.
// ============================================================
const SNAKE_HTML = `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; -webkit-tap-highlight-color: transparent; user-select: none; -webkit-user-select: none; }
  body { background: #0b0f17; color: #f8fafc; padding: 8px; display: flex; flex-direction: column; align-items: center; justify-content: flex-start; min-height: 100vh; overflow-x: hidden; }
  
  .console-shell { width: 100%; max-width: 340px; background: linear-gradient(180deg, #161e2e 0%, #0f1522 100%); border-radius: 18px; padding: 12px; box-shadow: 0 12px 30px rgba(0,0,0,0.65), inset 0 1px 0 rgba(255,255,255,0.08); border: 1px solid #263248; display: flex; flex-direction: column; gap: 10px; }
  
  .top-bar { display: flex; justify-content: space-between; align-items: center; background: #0b101b; padding: 8px 12px; border-radius: 12px; border: 1px solid #1e293b; }
  .brand { display: flex; align-items: center; gap: 8px; }
  .brand-icon { width: 28px; height: 28px; border-radius: 8px; background: rgba(16, 185, 129, 0.15); border: 1px solid rgba(16, 185, 129, 0.35); display: flex; align-items: center; justify-content: center; color: #10b981; }
  .brand-text .sub { font-size: 8px; color: #64748b; letter-spacing: 0.8px; text-transform: uppercase; font-weight: 700; }
  .brand-text .main { font-size: 13px; font-weight: 800; color: #f1f5f9; letter-spacing: 0.3px; }
  
  .stats-group { display: flex; gap: 12px; align-items: center; }
  .stat-box { text-align: right; }
  .stat-label { font-size: 8px; color: #64748b; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; display: flex; align-items: center; justify-content: flex-end; gap: 3px; }
  .stat-val { font-size: 16px; font-weight: 800; color: #10b981; font-variant-numeric: tabular-nums; line-height: 1.1; }
  .stat-box.best .stat-val { color: #f59e0b; }

  .screen-frame { position: relative; width: 100%; height: 192px; background-color: #090d16; background-image: radial-gradient(#1e293b 1px, transparent 1px); background-size: 12px 12px; border-radius: 12px; border: 2px solid #1e293b; box-shadow: inset 0 4px 12px rgba(0,0,0,0.8); overflow: hidden; display: flex; justify-content: center; align-items: center; }
  canvas { width: 312px; height: 180px; display: block; }

  .overlay-msg { position: absolute; inset: 0; background: rgba(9, 13, 22, 0.78); backdrop-filter: blur(2px); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; z-index: 5; transition: opacity 0.15s ease; }
  .overlay-msg.hidden { opacity: 0; pointer-events: none; }
  .overlay-title { font-size: 14px; font-weight: 800; color: #fff; letter-spacing: 0.4px; }
  .overlay-sub { font-size: 10px; color: #94a3b8; font-weight: 500; }

  .speed-bar { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; background: #0b101b; padding: 5px; border-radius: 11px; border: 1px solid #1e293b; }
  .spd-btn { background: transparent; border: 1px solid transparent; color: #64748b; border-radius: 7px; padding: 6px 0; font-size: 10px; font-weight: 700; display: flex; align-items: center; justify-content: center; gap: 4px; cursor: pointer; transition: all 0.12s ease; }
  .spd-btn svg { width: 12px; height: 12px; }
  .spd-btn.active { background: #1e293b; color: #38bdf8; border-color: #334155; box-shadow: 0 2px 6px rgba(0,0,0,0.3); }

  .controls-deck { display: flex; justify-content: space-between; align-items: center; background: #0b101b; padding: 10px 12px; border-radius: 14px; border: 1px solid #1e293b; gap: 10px; }
  
  .side-actions { display: flex; flex-direction: column; gap: 8px; flex: 1; }
  .act-btn { width: 100%; background: #161f30; border: 1px solid #28364f; color: #e2e8f0; border-radius: 10px; padding: 9px 10px; font-size: 11px; font-weight: 700; display: flex; align-items: center; justify-content: center; gap: 6px; cursor: pointer; box-shadow: 0 3px 0 #090d15; transition: transform 0.06s ease, box-shadow 0.06s ease, background 0.1s; }
  .act-btn svg { width: 14px; height: 14px; }
  .act-btn:active { transform: translateY(2px); box-shadow: 0 1px 0 #090d15; }
  .act-btn.emerald { background: linear-gradient(180deg, #10b981 0%, #059669 100%); border-color: #34d399; color: #fff; box-shadow: 0 3px 0 #064e3b; }
  .act-btn.emerald:active { box-shadow: 0 1px 0 #064e3b; }
  .act-btn.amber { background: linear-gradient(180deg, #f59e0b 0%, #d97706 100%); border-color: #fbbf24; color: #fff; box-shadow: 0 3px 0 #78350f; }

  .dpad-cluster { display: grid; grid-template-columns: repeat(3, 44px); grid-template-rows: repeat(2, 42px); gap: 5px; }
  .pad-btn { background: linear-gradient(180deg, #1e293b 0%, #131c2e 100%); border: 1px solid #334155; border-radius: 10px; color: #f8fafc; display: flex; align-items: center; justify-content: center; cursor: pointer; box-shadow: 0 3px 0 #070a10, inset 0 1px 0 rgba(255,255,255,0.1); touch-action: manipulation; transition: transform 0.05s ease, background 0.05s ease; }
  .pad-btn svg { width: 20px; height: 20px; pointer-events: none; }
  .pad-btn:active, .pad-btn.pressed { transform: translateY(2px); box-shadow: 0 1px 0 #070a10; background: #2563eb; border-color: #60a5fa; color: #fff; }
  .pad-up { grid-column: 2; grid-row: 1; }
  .pad-left { grid-column: 1; grid-row: 2; }
  .pad-down { grid-column: 2; grid-row: 2; }
  .pad-right { grid-column: 3; grid-row: 2; }

  .footer-bar { display: flex; justify-content: space-between; align-items: center; padding: 0 4px; font-size: 9px; color: #475569; font-weight: 600; }
  .footer-bar span { color: #38bdf8; }
</style>
</head>
<body>

<div class="console-shell">
  <div class="top-bar">
    <div class="brand">
      <div class="brand-icon">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
          <path d="M12 2a4 4 0 0 0-4 4v2H6a4 4 0 0 0-4 4v2a4 4 0 0 0 4 4h2v2a4 4 0 0 0 4 4h2a4 4 0 0 0 4-4v-2h2a4 4 0 0 0 4-4v-2a4 4 0 0 0-4-4h-2V6a4 4 0 0 0-4-4h-2z"/>
        </svg>
      </div>
      <div class="brand-text">
        <div class="sub">ARCADE ENGINE</div>
        <div class="main">SNAKE PRO</div>
      </div>
    </div>

    <div class="stats-group">
      <div class="stat-box">
        <div class="stat-label">SCORE</div>
        <div class="stat-val" id="score">000</div>
      </div>
      <div class="stat-box best">
        <div class="stat-label">
          <svg viewBox="0 0 24 24" width="9" height="9" fill="currentColor"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>
          BEST
        </div>
        <div class="stat-val" id="best-score">000</div>
      </div>
    </div>
  </div>

  <div class="screen-frame">
    <canvas id="gameCanvas" width="312" height="180"></canvas>
    <div class="overlay-msg" id="overlay">
      <div class="overlay-title" id="overlay-title">READY TO PLAY</div>
      <div class="overlay-sub" id="overlay-sub">Tekan tombol arah di bawah untuk mulai</div>
    </div>
  </div>

  <div class="speed-bar">
    <button class="spd-btn" id="spd-easy" onpointerdown="setSpeed(145, 'spd-easy')">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/></svg>
       Slow
    </button>
    <button class="spd-btn active" id="spd-mid" onpointerdown="setSpeed(100, 'spd-mid')">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
      Normal
    </button>
    <button class="spd-btn" id="spd-hard" onpointerdown="setSpeed(65, 'spd-hard')">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>
      Turbo
    </button>
  </div>

  <div class="controls-deck">
    <div class="side-actions">
      <button class="act-btn emerald" onpointerdown="resetGame()">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>
        <span>Reset</span>
      </button>
      <button class="act-btn" id="pause-btn" onpointerdown="togglePause()">
        <svg id="pause-icon" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>
        <span id="pause-text">Pause</span>
      </button>
    </div>

    <div class="dpad-cluster">
      <button class="pad-btn pad-up" id="btn-UP" onpointerdown="queueDir('UP', event)">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="m18 15-6-6-6 6"/></svg>
      </button>
      <button class="pad-btn pad-left" id="btn-LEFT" onpointerdown="queueDir('LEFT', event)">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>
      </button>
      <button class="pad-btn pad-down" id="btn-DOWN" onpointerdown="queueDir('DOWN', event)">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>
      </button>
      <button class="pad-btn pad-right" id="btn-RIGHT" onpointerdown="queueDir('RIGHT', event)">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>
      </button>
    </div>
  </div>

  <div class="footer-bar">
    <div id="speed-label">MODE: NORMAL</div>
    <div>POWERED BY <span>XVNSYNC</span></div>
  </div>
</div>

<script>
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const gridSize = 12;
const cols = Math.floor(canvas.width / gridSize);
const rows = Math.floor(canvas.height / gridSize);

let snake = [];
let food = { x: 15, y: 7 };
let dx = 1;
let dy = 0;
let moveQueue = [];
let score = 0;
let bestScore = 0;
let isPaused = false;
let gameSpeed = 100;
let gameStarted = false;
let isGameOver = false;
let lastTick = 0;

const PAUSE_SVG = '<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>';
const PLAY_SVG = '<polygon points="6 4 20 12 6 20 6 4"/>';

function initState() {
  snake = [{ x: 6, y: 7 }, { x: 5, y: 7 }, { x: 4, y: 7 }];
  dx = 1;
  dy = 0;
  moveQueue = [];
  score = 0;
  isPaused = false;
  gameStarted = false;
  isGameOver = false;
  document.getElementById('score').textContent = '000';
  setOverlay(true, 'READY TO PLAY', 'Tekan tombol arah di bawah untuk mulai');
  updatePauseUI();
  generateFood();
  renderScene();
}

function setOverlay(visible, title, sub) {
  const el = document.getElementById('overlay');
  if (visible) {
    document.getElementById('overlay-title').textContent = title;
    document.getElementById('overlay-sub').textContent = sub;
    el.classList.remove('hidden');
  } else {
    el.classList.add('hidden');
  }
}

function generateFood() {
  let valid = false;
  while (!valid) {
    const fx = Math.floor(Math.random() * cols);
    const fy = Math.floor(Math.random() * rows);
    valid = !snake.some(s => s.x === fx && s.y === fy);
    if (valid) food = { x: fx, y: fy };
  }
}

function queueDir(dir, ev) {
  if (ev && ev.preventDefault) ev.preventDefault();

  if (isGameOver) {
    initState();
  }

  if (!gameStarted) {
    gameStarted = true;
    setOverlay(false);
    lastTick = performance.now();
  }

  if (isPaused) return;

  const lastDir = moveQueue.length > 0 ? moveQueue[moveQueue.length - 1] : { dx, dy };
  let ndx = lastDir.dx;
  let ndy = lastDir.dy;

  if (dir === 'LEFT' && lastDir.dx !== 1) { ndx = -1; ndy = 0; }
  else if (dir === 'RIGHT' && lastDir.dx !== -1) { ndx = 1; ndy = 0; }
  else if (dir === 'UP' && lastDir.dy !== 1) { ndx = 0; ndy = -1; }
  else if (dir === 'DOWN' && lastDir.dy !== -1) { ndx = 0; ndy = 1; }

  if ((ndx !== lastDir.dx || ndy !== lastDir.dy) && moveQueue.length < 2) {
    moveQueue.push({ dx: ndx, dy: ndy });
  }
}

function stepGame() {
  if (moveQueue.length > 0) {
    const next = moveQueue.shift();
    dx = next.dx;
    dy = next.dy;
  }

  const head = { x: snake[0].x + dx, y: snake[0].y + dy };

  if (head.x < 0 || head.x >= cols || head.y < 0 || head.y >= rows || snake.some((p, i) => i !== 0 && p.x === head.x && p.y === head.y)) {
    isGameOver = true;
    gameStarted = false;
    setOverlay(true, 'GAME OVER • SKOR ' + score, 'Tekan arah atau Reset untuk main lagi');
    return;
  }

  snake.unshift(head);

  if (head.x === food.x && head.y === food.y) {
    score += 10;
    document.getElementById('score').textContent = String(score).padStart(3, '0');
    if (score > bestScore) {
      bestScore = score;
      document.getElementById('best-score').textContent = String(bestScore).padStart(3, '0');
    }
    generateFood();
  } else {
    snake.pop();
  }
}

function drawRoundedRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
  ctx.fill();
}

function renderScene() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const fx = food.x * gridSize + gridSize / 2;
  const fy = food.y * gridSize + gridSize / 2;
  ctx.save();
  ctx.shadowColor = '#f43f5e';
  ctx.shadowBlur = 8;
  ctx.fillStyle = '#f43f5e';
  ctx.beginPath();
  ctx.arc(fx, fy, gridSize / 2 - 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  snake.forEach((part, index) => {
    const px = part.x * gridSize + 1;
    const py = part.y * gridSize + 1;
    const sz = gridSize - 2;

    if (index === 0) {
      ctx.fillStyle = '#34d399';
      drawRoundedRect(px, py, sz, sz, 3.5);

      ctx.fillStyle = '#064e3b';
      const eyeX = part.x * gridSize + (dx === 1 ? 8 : dx === -1 ? 3 : 4);
      const eyeY = part.y * gridSize + (dy === 1 ? 8 : dy === -1 ? 3 : 4);
      ctx.beginPath();
      ctx.arc(eyeX, eyeY, 1.3, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = index % 2 === 0 ? '#10b981' : '#059669';
      drawRoundedRect(px, py, sz, sz, 2.5);
    }
  });
}

function loop(now) {
  if (gameStarted && !isPaused && !isGameOver) {
    if (now - lastTick >= gameSpeed) {
      lastTick = now;
      stepGame();
      renderScene();
    }
  }
  requestAnimationFrame(loop);
}

function setSpeed(ms, btnId) {
  gameSpeed = ms;
  document.querySelectorAll('.spd-btn').forEach(b => b.classList.remove('active'));
  document.getElementById(btnId).classList.add('active');
  const label = btnId === 'spd-easy' ? 'SLOW' : btnId === 'spd-mid' ? 'NORMAL' : 'TURBO';
  document.getElementById('speed-label').textContent = 'MODE: ' + label;
}

function resetGame() {
  initState();
}

function updatePauseUI() {
  const btn = document.getElementById('pause-btn');
  const icon = document.getElementById('pause-icon');
  const txt = document.getElementById('pause-text');
  if (isPaused) {
    btn.classList.add('amber');
    icon.innerHTML = PLAY_SVG;
    txt.textContent = 'Resume';
  } else {
    btn.classList.remove('amber');
    icon.innerHTML = PAUSE_SVG;
    txt.textContent = 'Pause';
  }
}

function togglePause() {
  if (!gameStarted || isGameOver) return;
  isPaused = !isPaused;
  updatePauseUI();
  if (isPaused) {
    setOverlay(true, 'GAME PAUSED', 'Tekan Resume untuk melanjutkan');
  } else {
    setOverlay(false);
    lastTick = performance.now();
  }
}

initState();
requestAnimationFrame(loop);
</script>
</body>
</html>`;

function getBotMetaInfo() {
    return {
        deviceListMetadata: {},
        deviceListMetadataVersion: 2,
        botMetadata: {
            messageDisclaimerText: '',
            botResponseId: crypto.randomUUID(),
            verificationMetadata: {
                proofs: [
                    {
                        version: 1,
                        useCase: 1,
                        signature: 'TklYRUwuTWVzc2FnZUJ1aWxkZXJWNC43LVZlcmlmaWNhdGlvblNpZ25hdHVyZS5NZXRhZGF0YeN55YRyad2+ZA==',
                        certificateChain: [
                            'TklYRUwuTWVzc2FnZUJ1aWxkZXJWNC43LUNlcnRpZmljYXRlQ2hhaW4uTWV0YWRhdGEOvtJr968bbpKdZreOTwkk9aPN++XPE60RfuzNLkXXc7LE8BOkJOWRpo2oNXaRJ3uCNJ43HY3A+oetnvHSfcxWqmvvTSrBOI5V1NOD6RMsZ/st1XVPUx83AGps1l5jYBOYzqMNy6un2tToJ2Bt9bXRo29tWLZTu8m7TNY/hISwVpVc5tjSet5U7btPN+dMIx2UvykB1jcbWGsdklheeuz8RXSStNXzeaGvsf1lpZ/ugLE4b2BdmlRNKrY6zLE4qFtRYQoS7axOyQX+4QUyN2m9bfm7urQmn+QRSXJwMO7X5kAJJLbkVGJFt9Pm9VXPwQVrK2aaqiXlpusj+7DfDw00OULmYMmZDTqXM0nUVLxj13z0LhMQoQhhNG8utdUn4uKOFceliTZ/xiP+A54GnX9620641bqw3ctfh9NNXPsTEK8hAUD7FDqUhVntHmoEYYEHq8X1tHHZYP49/f2iezTiE8AUaoZo42/jIWQIKohOGNUib2hEqMkW8NsR8vPihvNuqPc0zKZcl6359YFQdjiiW8kCRD/rsDOr9v1eYLFZKYloFyzFqEgj+jcG/V47elOjShJ5CCPwatXwP6HIloVwtgygFsnOFmCg6Ojoivfoz8Nw1qxFwg5OU2cq/1WbWNELKnaFg4eUWCAIJ/3ZIJsEPkgemZxGhE+hdiNn9dkQYBJs1kx2BxdIkJmQ9vJSKkrMz6lTxZM3IJ9mhmKS6zYdU1ppeAao0/ayte997DQParb/AHLN79g0iW1ad0z8ir5jAl0q3a+UZPTSa4YiSqC2PZ/gfxG5wvL2mKmeKowG0RXjmEp5iNxrni+T/HRLZOoH7y0DQ24nMCPg',
                            'TklYRUwuTWVzc2FnZUJ1aWxkZXJWNC43LUNlcnRpZmljYXRlQ2hhaW4uTWV0YWRhdGHsL0Ccm0ELINFZ2IaBhKaeWnVuh0o6nZLCioCn9xpSADzwIS5VCWO+1eVXT2atJOyf7FYlpB0/JA3Us+aQtekuIkHu/zBXijORZ4ClF4+sF3cSTNg6gY/+6iwLK/zs3bMg+GeJrcI65vXfs95Shxlb2Rd5GRT2/2yBmR6Zkf5QwMJuptUHWtM26WY7/xlkEKGFYDZVqOSylusiOzSALa815zC6dCiHoJNLBEKMlaZZQOk57/+OYoU5zzTaEgLhyvNFHSyAlyLQ3SGFtVHAaJZHSmmSPyJowCOB+92Gkk6SWVMsk6FbU8QJWFtlhzV/W/gZ7WzUlS/AKgN0th9/cq20ToFkW7X9c+rtYavufmuieqFhXgaMD8AGsoN9QC/HzNC9D1nydPfFYEUr9BHVy2nF5gM58Y59r2rT8p5LPARIkUp8g+5DLhyW0tdZFZ1305o4AHCayZnp5rjcU2Xi/c1Qf/djBGakmijlMs4aMzKJYD0c4Q8jdI7sNyd876K2wRD+L6KeD2QB3PtCS4P7BWAl5gh5CJ6ZBrwcaKXZqcSjEwm52MqVCgYZdapAaNYUy/QndttjLOG0wxxwuX1hIhMjPnIKZR1kwnqD5EqlHpilrnojRZvjVGN4zEKmilS8rNstt4HHs/D849W+Q6LRVWiWMs0cT2IugrX+Skxd8En7Gq52UEmuVBrSTpN+UpIu20NsVb9lsvuYh3XO441606tOEY2eKcZJdTtqrOTNqbbTk0zVn1yhbOCvmfctBNDhTwaC5QMi0P9wjU5XI9SBtkdQLizc5oqpoiHeqgb8+aJHVLcbgIJ/KLZKtRWFDfzRNM02Csx4etUUapVd2NA/L0oMs/O5T9sVj9FBJ7q99GWr3PVmxJb36mHZLXC4k1gGN9swE0LtzYsUdT5tUo9ri/hS3W/SM+F1p4Kh4QIgRcG3ciIHGN44bnDh3HDCz0fDnzKYw0bclMxZPctEyJ5gEOPF6OAkjD9dEaRGq/tEPf1k9Aub+v2dEjnfrYWAm4E5Zfhs2Xh0CT0k+SzhgKd0K/46ChJ20G5+blwpIvahvTVS68+aVIX6CwXs4tcVx6FnmVsMOOkIasfaqQLZYbNBkuLoZnQAq4j8yRekrQ=='
                        ]
                    }
                ]
            }
        }
    };
}

module.exports = {
    name: 'snake',
    aliases: ['snake', 'ular'],
    description: 'Juega Snake Pro Console en WhatsApp',

    async run({ sock, msg, from, text, prefix, commandName, config }) {
        // Compatibilidad con tu código original: client = sock, m = msg, wreply = reply
        const client = sock;
        const m = msg;
        const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });
        const wreply = reply;

        const react = async (emoji) => {
            try {
                if (typeof m.react === 'function') {
                    await m.react(emoji);
                } else {
                    await client.sendMessage(m.chat, {
                        react: {
                            text: emoji,
                            key: m.key
                        }
                    });
                }
            } catch {}
        };

        await react('⏳');

        try {
            const botMetaInfo = getBotMetaInfo();

            const msgId = await client.relayMessage(
                m.chat,
                {
                    messageContextInfo: botMetaInfo,
                    botForwardedMessage: {
                        message: {
                            richResponseMessage: {
                                messageType: 1,
                                submessages: [
                                    {
                                        messageType: 2,
                                        messageText: '> ◦❒ Loading...'
                                    }
                                ],
                                contextInfo: {
                                    forwardingScore: 1,
                                    isForwarded: true,
                                    forwardedAiBotMessageInfo: {
                                        botJid: '867051314767696@bot'
                                    },
                                    forwardOrigin: 4
                                }
                            }
                        }
                    }
                },
                {}
            );

            const unifiedData = Buffer.from(
                JSON.stringify({
                    response_id: crypto.randomUUID(),
                    sections: [
                        {
                            view_model: {
                                primitive: {
                                    __typename: 'GenAIaeacdsnwHtmlPrimitive',
                                    payload: SNAKE_HTML,
                                    trusted_sources: ['nixel.dev']
                                },
                                __typename: 'GenAISingleLayoutViewModel'
                            }
                        }
                    ]
                })
            ).toString('base64');

            await client.relayMessage(
                m.chat,
                {
                    messageContextInfo: botMetaInfo,
                    botForwardedMessage: {
                        message: {
                            protocolMessage: {
                                key: {
                                    remoteJid: m.chat,
                                    fromMe: true,
                                    id: msgId
                                },
                                type: 14,
                                editedMessage: {
                                    messageContextInfo: botMetaInfo,
                                    botForwardedMessage: {
                                        message: {
                                            richResponseMessage: {
                                                messageType: 1,
                                                submessages: [
                                                    {
                                                        messageType: 2,
                                                        messageText: '> ╭─❁ *SNAKE PRO CONSOLE* ❁\n> ◦❒ Gunakan tombol arah di bawah layar untuk mengendalikan ular.\n> ╰─❁'
                                                    }
                                                ],
                                                unifiedResponse: {
                                                    data: unifiedData
                                                },
                                                contextInfo: {
                                                    forwardingScore: 1,
                                                    isForwarded: true,
                                                    forwardedAiBotMessageInfo: {
                                                        botJid: '867051314767696@bot'
                                                    },
                                                    forwardOrigin: 4
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                },
                {}
            );

            await react('✅');
        } catch (err) {
            console.error('[SNAKE] Error:', err);
            await react('❌');
            return wreply(`> ◦❒ ❌ *Error Snake Game:* ${err.message || err}`);
        }
    }
};
