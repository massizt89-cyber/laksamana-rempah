// Laksamana Rempah — Armada Nusantara: boot, loop permainan, mode screenshot,
// dan self-test. Satu-satunya file yang menyentuh DOM (selain hud.js).
// v6: renderer Three.js (render.js) + HUD DOM (hud.js) + save localStorage.
import { PORTS, STEP, VIEW_HEIGHT, VIEW_WIDTH } from './config.js';
import { createWorld, resetWorld, startGame, openTrade, closeTrade, stepWorld } from './world.js';
import { initRenderer, renderWorld, snapCamera, pickWater, getQuality, getPixelRatio } from './render.js';
import { initHUD, updateHUD } from './hud.js';
import { ensureAudio, playCannon, playCoin, toggleMute, isMuted, isAudioAvailable } from './audio.js';
import { attachInput, createInput } from './input.js';
import { enemyInArc } from './cannon.js';
import { buySpice, sellSpice } from './cargo.js';
import { buyUpgrade } from './ports.js';
import { stageShot, runSelfTest } from './shots.js';
import { saveGame, loadSave, applySave, clearSave } from './save.js';

const canvas = document.getElementById('game');
const statusLine = document.getElementById('status');
const selftestNode = document.getElementById('selftest');
canvas.width = VIEW_WIDTH;
canvas.height = VIEW_HEIGHT;

const params = new URLSearchParams(window.location.search);
const seed = Number(params.get('seed') || '7') || 7;
const shotName = params.get('shot');
const selftest = params.get('selftest') === '1';

window.__errors = [];
window.addEventListener('error', (event) => {
  window.__errors.push(String(event.message || event.error));
});

const world = createWorld(seed);
window.__world = world;
window.__gameState = () => ({
  screen: world.screen,
  victory: world.victory, gameOver: world.gameOver,
  ship: {
    x: Math.round(world.ship.x), y: Math.round(world.ship.y),
    heading: Number(world.ship.heading.toFixed(3)),
    speed: Math.round(world.ship.speed),
    ammo: Math.floor(world.ship.ammo), ammoMax: world.ship.ammoMax,
    hull: Math.round(world.ship.hull), wallet: world.ship.wallet,
    score: world.ship.score, routesDone: world.ship.routesDone,
    cargo: { ...world.ship.cargo },
  },
  wind: { index: world.wind.index, speedKn: world.wind.speedKn, next: world.wind.next ? { ...world.wind.next } : null },
  enemies: world.enemies.map((e) => ({ name: e.name, x: Math.round(e.x), y: Math.round(e.y), hp: e.hp, state: e.state, classId: e.classId })),
  waypoint: world.waypoint ? { ...world.waypoint } : null,
  dockedPort: world.dockedPort ? world.dockedPort.id : null,
  tutorial: { ...world.tutorial },
  message: world.message,
  stats: { ...world.stats },
});
window.__saveGame = () => saveGame(world);
window.__loadSave = () => loadSave();
// v7.3: status audio + kualitas untuk probe/self-test (bukan untuk juri).
window.__audio = () => ({ available: isAudioAvailable(), muted: isMuted() });
window.__quality = () => ({ quality: getQuality(), pixelRatio: getPixelRatio() });

// v7.3: AudioContext hanya boleh dibuat sesudah gesture pemain
// (kebijakan autoplay). Listener ini idempotent via ensureAudio().
window.addEventListener('pointerdown', () => ensureAudio());
window.addEventListener('keydown', () => ensureAudio());

initRenderer(canvas, world);
const input = createInput();
attachInput(input, canvas, {
  // Sadar-reload: pakai sisi lain yang siap bila sisi sasaran sedang isi
  // ulang; hanya "masih diisi ulang" bila KEDUA sisi reload.
  pickFireSide: () => {
    const found = enemyInArc(world.ship, world.enemies);
    const want = found ? found.side : 'right';
    const other = want === 'right' ? 'left' : 'right';
    if (world.cannons[want] <= 0) return want;
    if (world.cannons[other] <= 0) return other;
    return want;
  },
});

initHUD(world, {
  onTradeAction: (action) => {
    doTradeAction(world, action);
    saveGame(world);
  },
  onCloseTrade: () => closeTrade(world),
  onClosePlanner: () => { world.screen = 'play'; },
  onStart: () => startGame(world),
  onContinue: () => {
    const d = loadSave();
    if (d) {
      applySave(world, d);
      startGame(world);
      world.message = 'Lanjutkan pelayaran! Selamat datang kembali, Laksamana.';
      world.messageTimer = 3;
    }
  },
  onRestart: () => {
    clearSave();
    resetWorld(world, (Date.now() % 100000) + 1);
    startGame(world);
  },
  onRouteRow: (port) => {
    if (!port) return;
    world.waypoint = { x: port.x, y: port.y };
    world.screen = 'play';
    world.message = `Tujuan ditandai: ${port.name} — ikuti garis merah putus-putus`;
    world.messageTimer = 3;
  },
  onMinimapClick: (wx, wy) => {
    world.waypoint = { x: Math.round(wx), y: Math.round(wy) };
    world.message = 'Waypoint ditandai — ikuti garis merah putus-putus';
    world.messageTimer = 3;
  },
  onHideTutorial: () => { world.tutorial.hidden = true; },
  onShowTutorial: () => { world.tutorial.hidden = false; },
  hasSave: () => loadSave() !== null,
});

function setStatus(text) {
  if (statusLine) statusLine.textContent = text;
}

function handleClick(world, x, y) {
  if (world.screen === 'title') { startGame(world); return; }
  if (world.screen === 'end') {
    clearSave();
    resetWorld(world, (Date.now() % 100000) + 1);
    startGame(world);
    return;
  }
  if (world.screen === 'trade' || world.screen === 'planner') return; // tombol DOM yang menangani
  // Layar permainan: klik laut -> waypoint (raycast ke bidang air 3D).
  if (world.screen === 'play') {
    const ndcX = (x / VIEW_WIDTH) * 2 - 1;
    const ndcY = -((y / VIEW_HEIGHT) * 2 - 1);
    const p = pickWater(ndcX, ndcY);
    if (p) {
      world.waypoint = p;
      world.message = 'Waypoint ditandai — ikuti garis merah putus-putus';
      world.messageTimer = 3;
    }
  }
}

function doTradeAction(world, action) {
  const parts = action.split(':');
  let result = null;
  if (parts[0] === 'buy') result = buySpice(world, parts[1], Number(parts[2]));
  else if (parts[0] === 'sell') result = sellSpice(world, parts[1], Number(parts[2]));
  else if (parts[0] === 'upgrade') result = buyUpgrade(world, parts[1]);
  else if (parts[0] === 'close') { closeTrade(world); return; }
  if (result) {
    world.message = result.reason;
    world.messageTimer = 3;
  }
}

function handleKey(world, key) {
  if (key === 'enter') {
    if (world.screen === 'title') startGame(world);
    else if (world.screen === 'end') {
      clearSave();
      resetWorld(world, (Date.now() % 100000) + 1);
      startGame(world);
    }
    return;
  }
  if (key === 't') {
    if (world.screen === 'trade') closeTrade(world);
    else if (world.screen === 'play' && openTrade(world)) { /* dagang dibuka */ }
    return;
  }
  if (key === 'r') {
    if (world.screen === 'planner') world.screen = 'play';
    else if (world.screen === 'play') world.screen = 'planner';
    return;
  }
  if (key === 'c') {
    if (world.screen === 'play') {
      const btn = document.getElementById('cargotoggle');
      if (btn) btn.click();
    }
    return;
  }
  if (key === 'escape') {
    if (world.screen === 'trade') closeTrade(world);
    else if (world.screen === 'planner') world.screen = 'play';
    return;
  }
  if (key === 'p') {
    world.paused = !world.paused;
    world.message = world.paused ? 'Jeda — tekan P untuk lanjut' : '';
    world.messageTimer = world.paused ? 999 : 0;
  }
  if (key === 'm') {
    // v7.3: M = bisu/nyala suara (tombol SUARA di bilah atas melakukan hal sama).
    ensureAudio();
    const m = toggleMute();
    const btn = document.getElementById('mutebtn');
    if (btn) btn.textContent = m ? 'SUARA: OFF' : 'SUARA: ON';
  }
}

function consumeInput(world) {
  if (input.pressedKey) {
    handleKey(world, input.pressedKey);
    input.pressedKey = null;
  }
  if (input.clicked) {
    handleClick(world, input.clicked.x, input.clicked.y);
    input.clicked = null;
  }
}

let saveTimer = 0;
let prevRoutesDone = 0;
function frameStep(world) {
  consumeInput(world);
  if (world.paused) return;
  const fire = input.fire;
  input.fire = null;
  stepWorld(world, { left: input.left, right: input.right, up: input.up, down: input.down, fire }, STEP);
  // Save otomatis: tiap 10 dtk saat berlayar + tiap rute selesai.
  if (world.screen === 'play' && !world.gameOver) {
    saveTimer += STEP;
    if (saveTimer >= 10) {
      saveTimer = 0;
      saveGame(world);
    }
    if (world.ship.routesDone > prevRoutesDone) {
      prevRoutesDone = world.ship.routesDone;
      saveGame(world);
    }
  }
}

window.addEventListener('beforeunload', () => {
  if (world.screen === 'play' && !world.gameOver) saveGame(world);
});

if (shotName) {
  // Mode screenshot: staging deterministik, render SATU frame (+ satu frame
  // lagi di rAF berikutnya supaya kompositor benar-benar menampilkan frame
  // WebGL sebelum screenshot diambil), lalu berhenti.
  try {
    stageShot(shotName, world);
    snapCamera();
    renderWorld(world, 0);
    updateHUD(world);
    await new Promise((resolve) => requestAnimationFrame(() => { renderWorld(world, 0); resolve(); }));
    document.title = `shot-ready:${shotName}`;
    setStatus(`Screenshot ${shotName} siap: skor ${world.ship.score}, muatan ${world.ship.cargo.pala + world.ship.cargo.cengkih + world.ship.cargo.lada}`);
  } catch (err) {
    document.title = `shot-error:${shotName}`;
    window.__errors.push(String(err && err.message ? err.message : err));
  }
} else if (selftest) {
  const result = runSelfTest(world);
  renderWorld(world, 0);
  updateHUD(world);
  const payload = JSON.stringify({ passed: result.passed, errors: window.__errors, checks: result.checks }, null, 1);
  if (selftestNode) {
    selftestNode.textContent = payload;
    selftestNode.style.display = 'block';
  }
  document.title = result.passed ? 'selftest-pass' : 'selftest-fail';
  setStatus(payload);
} else {
  let last = performance.now();
  let accumulator = 0;
  // v7.3: bunyi mengikuti peristiwa game — broadside pemain -> dentum,
  // dompet bertambah (dagang/rampasan) -> koin. Hanya di mode main biasa
  // (bukan screenshot/self-test: di sana loop tidak berjalan).
  let prevShots = world.stats.shotsFired;
  let prevWallet = world.ship.wallet;
  const loop = (now) => {
    const frameDt = Math.min(0.1, (now - last) / 1000);
    last = now;
    accumulator += frameDt;
    while (accumulator >= STEP) {
      frameStep(world);
      accumulator -= STEP;
    }
    if (world.stats.shotsFired > prevShots) playCannon();
    if (world.stats.shotsFired < prevShots) prevShots = world.stats.shotsFired; // reset sesudah restart
    prevShots = world.stats.shotsFired;
    if (world.ship.wallet > prevWallet) playCoin();
    if (world.ship.wallet < prevWallet) prevWallet = world.ship.wallet; // reset sesudah restart
    prevWallet = world.ship.wallet;
    renderWorld(world, frameDt);
    updateHUD(world);
    requestAnimationFrame(loop);
  };
  setStatus('Laksamana Rempah — Armada Nusantara. Tekan Enter untuk berlayar.');
  requestAnimationFrame(loop);
}
