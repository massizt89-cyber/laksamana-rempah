// Dunia game: state, langkah simulasi, ekonomi, dan kemenangan.
// Satu langkah = STEP detik; semua sistem (angin, muatan, meriam, musuh, badai)
// bertemu di sini.
import { CREW_NAMES, PORTS, ROUTES, WIN_WALLET, WORLD_HEIGHT, WORLD_WIDTH } from './config.js';
import { clamp, distance, mulberry32, randomRange } from './random.js';
import { createWind, sailSpeedFactor, updateWindRose } from './wind.js';
import { cargoLoad, crewEnoughForCannons, drainProvisions, loadSpeedFactor } from './cargo.js';
import { CANNON_RELOAD, arcSideForTarget, createCannons, fireBroadside } from './cannon.js';
import { damageEnemy, spawnEnemy, spawnEnemyAtHorizon, updateEnemy } from './enemy.js';
import { canDock, checkRouteCompletion, currentRoute } from './ports.js';
import { applyHazards, createHazards, updateStorms } from './storm.js';

export function createShip() {
  return {
    x: 2080, y: 1080, heading: -Math.PI * 0.78, speed: 0, sailTrim: 0.8,
    hull: 100, maxHull: 100, cannons: 8, crew: 24, maxCrew: 30,
    provisions: 6, provisionTimer: 0, cargo: { pala: 0, cengkih: 0, lada: 0 },
    capacity: 400, wallet: 2400, score: 0, upgrades: [],
    routeIndex: 0, routesDone: 0, recoil: 0, stormSlow: 1,
    hullDamageTimer: 0, reefTimer: 0,
    ammo: 24, ammoMax: 24, ammoRegenTimer: 0,
  };
}

export function createWorld(seed) {
  const rng = mulberry32(seed);
  const world = {
    seed, rng, time: 0, stepCount: 0,
    worldWidth: WORLD_WIDTH, worldHeight: WORLD_HEIGHT,
    ship: createShip(),
    wind: createWind(rng),
    enemies: [], cannonballs: [], smokes: [], splashes: [], damageNumbers: [],
    hazards: createHazards(rng, WORLD_WIDTH, WORLD_HEIGHT),
    cannons: createCannons(),
    screen: 'title', dockedPort: null, wasDocked: false,
    message: '', messageTimer: 0,
    camera: { x: 0, y: 0 },
    spawnTimer: 18, gameOver: false, victory: false, shake: 0,
    waypoint: null,
    tutorial: { step: 0, done: false, tradedMark: 0, startPort: null, routesMark: 0, hidden: false },
    stats: { shotsFired: 0, hits: 0, sunk: 0, traded: 0, profit: 0, routesDone: 0, distance: 0 },
  };
  updateCamera(world);
  return world;
}

export function resetWorld(world, seed) {
  const fresh = createWorld(seed);
  for (const key of Object.keys(fresh)) world[key] = fresh[key];
  return world;
}

export function updateCamera(world) {
  const ship = world.ship;
  world.camera.x = clamp(ship.x - 640, 0, WORLD_WIDTH - 1280);
  world.camera.y = clamp(ship.y - 400, 0, WORLD_HEIGHT - 800);
}

export function checkWin(state) {
  if (!state.gameOver && state.ship.wallet >= WIN_WALLET) {
    state.gameOver = true;
    state.victory = true;
    state.screen = 'end';
    state.message = `ARMADA JAYA! Dompet ${state.ship.wallet} emas — Nusantara milikmu!`;
    state.messageTimer = 5;
  }
}

// Satu langkah simulasi. `input`: {left, right, up, down, fire} sekali tekan per langkah.
export function stepWorld(world, input, dt) {
  if (world.gameOver) return;
  world.time += dt;
  world.stepCount += 1;
  const ship = world.ship;

  const changed = updateWindRose(world.wind, world.rng, dt);
  if (changed) {
    world.message = `Angin berubah: ${world.wind.speedKn} kn dari ${windNameShort(world.wind.index)}`;
    world.messageTimer = 3;
  }
  updateStorms(world.hazards, dt, WORLD_WIDTH, WORLD_HEIGHT);

  // Kemudi + layar (hanya saat layar permainan aktif).
  if (world.screen === 'play' || world.screen === 'planner') {
    const turnRate = 1.7;
    if (input.left) ship.heading -= turnRate * dt;
    if (input.right) ship.heading += turnRate * dt;
    if (input.up) ship.sailTrim = clamp(ship.sailTrim + dt * 1.6, 0.3, 1);
    if (input.down) ship.sailTrim = clamp(ship.sailTrim - dt * 1.6, 0.3, 1);
  }
  if (ship.recoil > 0) ship.recoil -= dt;

  // Kecepatan = angin x muatan x bekal x layar x badai.
  // v6: TIDAK ADA lantai kecepatan tetap — dorongan dari trim + angin.
  // Tahan ▲/W menaikkan trim cepat dan memberi dorongan layar (1 + 0,35×trim),
  // tapi laju tetap turun bila melawan angin (lantai angin 0,25). Kapal tetap
  // bergerak dari diam (trim awal 0,8 + dorongan trim), tapi caranya terasa
  // seperti berlayar: cepat saat angin belakang, merayap saat melawan angin.
  const windFactor = sailSpeedFactor(ship.heading, world.wind);
  const loadFactor = loadSpeedFactor(ship.cargo, ship.capacity);
  const hungerFactor = ship.provisions <= 0 ? 0.5 : 1;
  const sailBonus = ship.upgrades.includes('layar') ? 1.15 : 1;
  const stormFactor = ship.stormSlow || 1;
  ship.stormSlow = 1;
  const drive = input.up ? 1 + 0.35 * ship.sailTrim : 1;
  const targetSpeed = 125 * windFactor * loadFactor * hungerFactor * sailBonus * stormFactor * ship.sailTrim * drive;
  // v7.5: JANGKAR — kapal yang sandar diam di tempat selama pemain tidak
  // menahan ▲ untuk berangkat; layar/angin tidak boleh mendorongnya lepas
  // dari dermaga (dulu: dry-drift 20–38 px/dtk sampai undock sendiri).
  if (world.dockedPort && !input.up) {
    ship.speed = 0;
  } else {
    ship.speed += (targetSpeed - ship.speed) * Math.min(1, dt * 2.4);
    const prevX = ship.x; const prevY = ship.y;
    ship.x = clamp(ship.x + Math.cos(ship.heading) * ship.speed * dt, 30, WORLD_WIDTH - 30);
    ship.y = clamp(ship.y + Math.sin(ship.heading) * ship.speed * dt, 30, WORLD_HEIGHT - 30);
    world.stats.distance += distance(prevX, prevY, ship.x, ship.y);
  }

  const hazardMessage = applyHazards(world, ship, dt);
  if (hazardMessage) { world.message = hazardMessage; world.messageTimer = 2.5; }
  const provisionMessage = drainProvisions(ship, dt);
  if (provisionMessage) { world.message = provisionMessage; world.messageTimer = 3; }

  // Isi ulang meriam.
  if (world.cannons.left > 0) world.cannons.left -= dt;
  if (world.cannons.right > 0) world.cannons.right -= dt;
  if (world.cannons.flashLeft > 0) world.cannons.flashLeft -= dt;
  if (world.cannons.flashRight > 0) world.cannons.flashRight -= dt;
  // Amunisi: isi ulang pelan (+1 tiap 5 dtk) + cepat saat bersandar (+8/dtk).
  ship.ammoRegenTimer = (ship.ammoRegenTimer || 0) + dt;
  if (ship.ammoRegenTimer >= 5) {
    ship.ammoRegenTimer -= 5;
    if (ship.ammo < ship.ammoMax) ship.ammo += 1;
  }
  if (world.dockedPort && ship.ammo < ship.ammoMax) {
    ship.ammo = Math.min(ship.ammoMax, ship.ammo + 8 * dt);
  }
  // Waypoint: sampai di titik yang ditandai -> hapus, beri pesan.
  // (Radius tiba 60 — bukan 120: klik di tengah layar 3D mendarat ~115 unit
  // di depan kapal; radius 120 menghapus waypoint itu seketika sebelum
  // sempat terlihat/diikuti.)
  if (world.waypoint && distance(ship.x, ship.y, world.waypoint.x, world.waypoint.y) < 60) {
    world.waypoint = null;
    world.message = 'Sampai di titik yang ditandai!';
    world.messageTimer = 3;
  }
  if (input.fire && world.screen === 'play') {
    const side = input.fire;
    const result = fireBroadside(world, side);
    world.message = result.reason;
    world.messageTimer = 2;
  }

  // Peluru meriam.
  for (let i = world.cannonballs.length - 1; i >= 0; i -= 1) {
    const b = world.cannonballs[i];
    b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
    let hit = false;
    if (b.fromPlayer) {
      for (let j = world.enemies.length - 1; j >= 0; j -= 1) {
        const e = world.enemies[j];
        if (e.hp > 0 && distance(b.x, b.y, e.x, e.y) < 26) {
          // v6: kerusakan penuh hanya bila musuh di dalam busur saat kena;
          // di luar busur (bola meleset ke tepi) hanya setengah.
          const inArc = arcSideForTarget(ship, e.x, e.y) !== null;
          const dmg = inArc ? b.damage : Math.max(1, Math.floor(b.damage / 2));
          world.stats.hits += 1;
          // v7.3: kena TERLIHAT — cipratan + asap di titik kena (angka
          // damage didorong damageEnemy ke world.damageNumbers).
          world.splashes.push({ x: e.x, y: e.y, life: 0.6, max: 0.6 });
          world.smokes.push({ x: e.x, y: e.y, life: 0.5, max: 0.5, size: 10 });
          damageEnemy(world, e, dmg);
          hit = true;
          break;
        }
      }
    } else if (distance(b.x, b.y, ship.x, ship.y) < 24) {
      ship.hull -= b.damage;
      world.damageNumbers.push({ x: ship.x, y: ship.y, text: `-${b.damage}`, life: 1, max: 1, red: true });
      if (world.damageNumbers.length > 12) world.damageNumbers.shift();
      world.message = `Kapal tertembak! Lambung ${Math.max(0, Math.round(ship.hull))}/${ship.maxHull}`;
      world.messageTimer = 2;
      hit = true;
    }
    if (hit || b.life <= 0) {
      if (!hit) world.splashes.push({ x: b.x, y: b.y, life: 0.5, max: 0.5 });
      world.cannonballs.splice(i, 1);
    }
  }
  for (let i = world.smokes.length - 1; i >= 0; i -= 1) {
    world.smokes[i].life -= dt;
    if (world.smokes[i].life <= 0) world.smokes.splice(i, 1);
  }
  for (let i = world.splashes.length - 1; i >= 0; i -= 1) {
    world.splashes[i].life -= dt;
    if (world.splashes[i].life <= 0) world.splashes.splice(i, 1);
  }
  // v7.3: angka damage melayang naik 1 detik lalu hilang.
  for (let i = world.damageNumbers.length - 1; i >= 0; i -= 1) {
    world.damageNumbers[i].life -= dt;
    if (world.damageNumbers[i].life <= 0) world.damageNumbers.splice(i, 1);
  }

  // Musuh. v7.3: kapal tenggelam tidak lagi diupdate AI-nya — hitung mundur
  // 1,6 dtk sambil mengeluarkan buih, lalu dihapus dari daftar.
  for (let i = world.enemies.length - 1; i >= 0; i -= 1) {
    const e = world.enemies[i];
    if (e.sinking) {
      e.sinkTimer -= dt;
      e.sinkFx = (e.sinkFx || 0) - dt;
      if (e.sinkFx <= 0) {
        e.sinkFx = 0.25;
        world.splashes.push({ x: e.x + randomRange(world.rng, -15, 15), y: e.y + randomRange(world.rng, -15, 15), life: 0.5, max: 0.5 });
      }
      if (e.sinkTimer <= 0) world.enemies.splice(i, 1);
      continue;
    }
    updateEnemy(world, e, dt);
  }
  world.spawnTimer -= dt;
  if (world.spawnTimer <= 0 && world.enemies.length < 3 && world.screen === 'play') {
    world.spawnTimer = randomRange(world.rng, 22, 34);
    const cls = world.rng() < 0.45 ? 'fregat' : world.rng() < 0.6 ? 'prau' : 'perang';
    spawnEnemyAtHorizon(world, cls);
    world.message = 'Layar musuh terlihat di horizon!';
    world.messageTimer = 3;
  }

  // Sandar di pelabuhan.
  world.dockedPort = canDock(world);
  // v7.5: lepas sandar → tutup panel dagang otomatis (sabuk + penopang
  // jangkar: pasar tidak boleh tetap terbuka saat kapal sudah di laut).
  if (!world.dockedPort && world.screen === 'trade') closeTrade(world);
  if (world.dockedPort && !world.wasDocked) {
    checkRouteCompletion(world);
    if (world.screen === 'play') {
      world.message = `Bersandar di ${world.dockedPort.name} — tekan T untuk berdagang`;
      world.messageTimer = 4;
    }
  }
  world.wasDocked = Boolean(world.dockedPort);

  if (world.messageTimer > 0) world.messageTimer -= dt;
  if (world.messageTimer <= 0) world.message = '';
  // Getar layar (dipicu tembakan balik musuh) meluruh sendiri.
  if (world.shake > 0) world.shake = Math.max(0, world.shake - dt * 1.2);

  checkWin(world);
  if (ship.hull <= 0) {
    ship.hull = 0;
    world.gameOver = true;
    world.victory = false;
    world.screen = 'end';
    world.message = 'Kapal karam! Armada Nusantara kandas.';
    world.messageTimer = 5;
  }
  if (!crewEnoughForCannons(ship) && world.stepCount % 360 === 0) {
    world.message = 'Kru kurang untuk meriam — rekrut kru di pelabuhan!';
    world.messageTimer = 3;
  }
  updateTutorial(world);
  updateCamera(world);
}

// Tutorial 3 langkah: 1) beli muatan, 2) sampai di pelabuhan lain / rute
// selesai, 3) jual muatan. Maju dari peristiwa nyata permainan, bukan timer.
// (Langkah 2 memakai pelabuhan awal + routesDone, BUKAN rute aktif saat ini
// — rute aktif berganti tepat saat kapal tiba di tujuan, jadi membandingkan
// dengan rute aktif akan membuat tutorial macet di langkah 1.)
function updateTutorial(world) {
  const t = world.tutorial;
  if (!t || t.done) return;
  const ship = world.ship;
  if (t.step === 0 && cargoLoad(ship.cargo) > 0) {
    t.step = 1;
    t.startPort = world.dockedPort ? world.dockedPort.id : null;
    t.routesMark = ship.routesDone;
    world.message = 'Tutorial 1/3: muatan dibeli — berlayar ke pelabuhan tujuan (garis merah)!';
    world.messageTimer = 4;
  } else if (t.step === 1 && world.dockedPort && (world.dockedPort.id !== t.startPort || ship.routesDone > (t.routesMark || 0))) {
    t.step = 2;
    t.tradedMark = world.stats.traded;
    world.message = 'Tutorial 2/3: sampai di tujuan — jual muatanmu di pasar (T)!';
    world.messageTimer = 4;
  } else if (t.step === 2 && world.stats.traded > t.tradedMark) {
    t.step = 3;
    t.done = true;
    world.message = 'Tutorial selesai! Selamat berlayar, Laksamana!';
    world.messageTimer = 4;
  }
}

export function windNameShort(index) {
  return ['UTARA', 'TIMUR LAUT', 'TIMUR', 'TENGGARA', 'SELATAN', 'BARAT DAYA', 'BARAT', 'BARAT LAUT'][((index % 8) + 8) % 8];
}

export function openTrade(world) {
  if (!world.dockedPort) return false;
  world.screen = 'trade';
  return true;
}

export function closeTrade(world) {
  world.screen = 'play';
  checkWin(world);
}

export function startGame(world) {
  world.screen = 'play';
  world.message = 'Berlayar! Tujuan: kumpulkan 10.000 emas — rute 1: Banda → Ternate';
  world.messageTimer = 4;
}

export { cargoLoad };
export { currentRoute };
export { spawnEnemy };
