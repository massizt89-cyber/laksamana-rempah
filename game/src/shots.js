// Screenshot staging deterministik (?shot=cover|play|trade|end&seed=...)
// dan self-test terpandu. Setiap shot memainkan aturan sungguhan maju dari
// state awal berskrip, jadi frame-nya adalah render asli kode game.
import { STEP } from './config.js';
import { resetWorld, startGame, openTrade, stepWorld } from './world.js';
import { enemyInArc, fireBroadside } from './cannon.js';
import { damageEnemy, spawnEnemy } from './enemy.js';
import { buySpice, sellSpice } from './cargo.js';
import { buyUpgrade } from './ports.js';
import { distance } from './random.js';
import { saveGame, loadSave, applySave } from './save.js';

function setWind(world, index, speedKn) {
  world.wind.index = index;
  world.wind.from = (index * Math.PI) / 4 - Math.PI / 2;
  world.wind.speedKn = speedKn;
  world.wind.timer = 0;
  world.wind.nextChange = 30;
}

// v7.3: input kosong — kapal melayang bebas (dipakai tes kawanan/tenggelam).
function noInput() {
  return { left: false, right: false, up: false, down: false, fire: null };
}

function loadCargo(world, pala, cengkih, lada) {
  world.ship.cargo.pala = pala;
  world.ship.cargo.cengkih = cengkih;
  world.ship.cargo.lada = lada;
}

// Autopilot tempur: jaga musuh di busur kanan, tembak bila isi ulang siap.
function battleAutopilot(world) {
  const ship = world.ship;
  const target = enemyInArc(ship, world.enemies);
  let left = false; let right = false; let fire = null;
  const nearest = world.enemies[0];
  if (nearest) {
    const wantHeading = Math.atan2(nearest.y - ship.y, nearest.x - ship.x) - Math.PI / 2;
    const diff = wantHeading - ship.heading;
    const wrapped = ((diff + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    if (wrapped > 0.05) right = true;
    else if (wrapped < -0.05) left = true;
  }
  if (target && target.side === 'right' && world.cannons.right <= 0) fire = 'right';
  return { left, right, up: true, down: false, fire };
}

function stageCover(world) {
  resetWorld(world, 7);
  const ship = world.ship;
  ship.x = 1300; ship.y = 900; ship.heading = -Math.PI / 2; ship.sailTrim = 0.85;
  // v7: dompet 9.000 selama staging — 12.480 akan memicu layar menang
  // (WIN_WALLET 10.000) begitu stepWorld jalan. Dipulihkan ke 12.480 di
  // akhir staging, sebelum frame diambil.
  ship.wallet = 9000; ship.score = 1240;
  ship.routeIndex = 2; ship.routesDone = 2;
  loadCargo(world, 120, 80, 120);
  setWind(world, 7, 14); // BARAT LAUT, 14 kn
  startGame(world);
  spawnEnemy(world, 'perang', 1530, 880); // Kapal Perang Portugis di busur kanan
  world.enemies[0].reload = 6; // jangan menembak balik selama staging cover
  // v7.3: kapal perang KEDUA jauh di horizon (bukan fregat) — supaya pack
  // hunting TERLIHAT di cover: dua kapal perang sekelas, satu MENYERANG,
  // satunya ikut MENGEJAR. (Pack hunting hanya memanggil musuh sekelas.)
  spawnEnemy(world, 'perang', 2300, 350); // Kapal Perang Portugis kedua
  for (let i = 0; i < 240; i += 1) stepWorld(world, battleAutopilot(world), STEP);
  // v5: kunci haluan akhir seperti v4 (-138,7°). Sejak laju kapal dinaikkan,
  // autopilot memutar kapal lebih jauh (haluan -65,6°) sehingga kapal perang
  // jatuh di kanan-bawah dan pita "ISI ULANG…" menumpuk pita namanya, plus
  // pita "BUSUR MERIAM" menumpuk pita nama jong. Staging ini memang
  // diskenario (posisi kapal perang + fregat dihitung dari haluan), jadi
  // haluan akhir dikunci eksplisit di sini.
  ship.heading = (-138.7 * Math.PI) / 180;
  // Momen puncak: kapal perang segar tepat di busur kanan, broadside ditembakkan
  // 0,3 detik sebelum frame diambil — bola meriam, asap, dan kilat masih terlihat.
  let warship = world.enemies.find((e) => e.classId === 'perang');
  if (!warship) warship = spawnEnemy(world, 'perang', 0, 0);
  // Kapal perang di busur kanan TAPI lebih ke depan (54° dari haluan, bukan
  // 90°) — kamera 3D menatap ke depan, jadi musuh di sisi tegak lurus jatuh
  // di tepi frame. Batas depan busur = 90° - CANNON_ARC (38°) = 52°.
  const beam = ship.heading + (54 * Math.PI) / 180;
  warship.x = ship.x + Math.cos(beam) * 220;
  warship.y = ship.y + Math.sin(beam) * 220;
  warship.heading = Math.atan2(ship.y - warship.y, ship.x - warship.x);
  warship.hp = warship.maxHp;
  warship.reload = 5;
  // Broadside penutup: isi ulang amunisi penuh dulu (autopilot sudah
  // menembak 2x selama staging) supaya pesan & panel meriam konsisten
  // (16/24), dan pesan diambil dari hasil tembakan ini.
  world.ship.ammo = 24;
  world.cannons.right = 0;
  const finale = fireBroadside(world, 'right');
  world.message = finale.reason;
  world.messageTimer = 2;
  for (let i = 0; i < 18; i += 1) {
    stepWorld(world, { left: false, right: false, up: false, down: false, fire: null }, STEP);
  }
  // v4: kapal kedua dipindah ke laut terbuka kiri-atas (tadinya di pojok
  // kanan-atas, label namanya ketutup bilah judul + panel rute). Posisi
  // dihitung dari kamera saat ini supaya deterministik.
  // Di luar aggro pribadi 620, tetapi di dalam radius pack 992 dan
  // <700 dari pemburu: MENGEJAR di cover benar-benar dipicu kawanan.
  const packmate = world.enemies.filter((e) => e.classId === 'perang')[1];
  if (packmate) {
    packmate.x = ship.x - 560;
    packmate.y = ship.y - 400;
    packmate.heading = Math.atan2(ship.y - packmate.y, ship.x - packmate.x);
    packmate.hp = packmate.maxHp;
    packmate.reload = 6;
    // v7.3b: JALANKAN beberapa step sesudah reposisi supaya state musuh
    // diturunkan dari posisi BARU (sebelumnya label "MENGEJAR!" tidak
    // muncul karena state masih dari posisi lama di horizon).
    for (let i = 0; i < 6; i += 1) {
      stepWorld(world, { left: false, right: false, up: false, down: false, fire: null }, STEP);
    }
  }
  // v7: pulihkan dompet tampilan (12.480) setelah semua stepWorld selesai.
  ship.wallet = 12480;
  return world;
}

function stagePlay(world) {
  resetWorld(world, 7);
  const ship = world.ship;
  ship.x = 1200; ship.y = 900; ship.heading = 0; ship.sailTrim = 0.9;
  ship.wallet = 3200; ship.score = 640;
  ship.routeIndex = 1; ship.routesDone = 1;
  loadCargo(world, 60, 40, 50);
  setWind(world, 6, 16); // BARAT, 16 kn — angin dari belakang
  startGame(world);
  spawnEnemy(world, 'fregat', 1850, 620);
  
  for (let i = 0; i < 300; i += 1) {
    stepWorld(world, { left: false, right: false, up: true, down: false, fire: null }, STEP);
  }
  ship.hull = ship.maxHull; // kerusakan badai insidental dibersihkan untuk shot ini
  world.message = '';
  world.messageTimer = 0;
  world.screen = 'planner';
  return world;
}

function stageTrade(world) {
  resetWorld(world, 7);
  const ship = world.ship;
  ship.x = 2250; ship.y = 900;
  ship.wallet = 12480; ship.score = 1240;
  ship.routeIndex = 2; ship.routesDone = 2;
  ship.upgrades = ['layar', 'bekal'];
  loadCargo(world, 120, 80, 120);
  setWind(world, 7, 14);
  startGame(world);
  world.dockedPort = { id: 'banda', name: 'Banda', x: 2250, y: 900, note: 'Pulau Pala' };
  world.wasDocked = true;
  openTrade(world);
  return world;
}

function stageEnd(world) {
  resetWorld(world, 7);
  const ship = world.ship;
  ship.score = 3240; ship.wallet = 15230;
  ship.routesDone = 5; ship.routeIndex = 5;
  world.stats.profit = 9850; world.stats.sunk = 3;
  world.stats.shotsFired = 64; world.stats.hits = 41;
  world.stats.traded = 520; world.stats.distance = 48200;
  loadCargo(world, 0, 0, 0);
  setWind(world, 3, 12);
  world.screen = 'end';
  world.victory = true;
  return world;
}


export function stageShot(name, world) {
  let w;
  if (name === 'play') w = stagePlay(world);
  else if (name === 'trade') w = stageTrade(world);
  else if (name === 'end') w = stageEnd(world);
  else w = stageCover(world);
  // Tutorial disembunyikan di semua screenshot (bukan bagian adegan).
  world.tutorial.done = true;
  world.tutorial.step = 3;
  world.waypoint = null;
  return w;
}

// Self-test terpandu: berlayar, tempur, dagang, rute, angin. Kembalikan hasil per cek.
export function runSelfTest(world) {
  
  const checks = [];
  const check = (name, ok, detail) => checks.push({ name, ok: Boolean(ok), detail: String(detail) });
  try {
    resetWorld(world, 11);
    startGame(world);
    const x0 = world.ship.x; const y0 = world.ship.y;
    for (let i = 0; i < 600; i += 1) {
      stepWorld(world, { left: false, right: false, up: true, down: false, fire: null }, STEP);
    }
    const moved = distance(x0, y0, world.ship.x, world.ship.y);
    check('berlayar-10-detik', moved > 300, `kapal bergerak ${Math.round(moved)} px dalam 10 detik (tahan ▲)`);
    check('angin-jalan', world.wind.timer > 0, `timer angin ${world.wind.timer.toFixed(1)} dtk`);

    // Tempur: fregat tepat di busur kanan, tembak, pastikan peluru + kerusakan.
    const ship = world.ship;
    ship.heading = -Math.PI / 2;
    // v7: musuh hanya memburu kapal kaya — dompet tebal supaya fregat
    // mendekat/menyerang, bukan patroli menjauh dari busur.
    ship.wallet = 6000;
    const foe = spawnEnemy(world, 'fregat', ship.x + 200, ship.y);
    const hpBefore = foe.hp;
    let fired = false;
    for (let i = 0; i < 240; i += 1) {
      const target = enemyInArc(ship, world.enemies);
      const fire = target && target.side === 'right' && world.cannons.right <= 0 ? 'right' : null;
      if (fire) fired = true;
      stepWorld(world, { left: false, right: false, up: false, down: false, fire }, STEP);
      if (foe.hp <= 0) break;
    }
    check('meriam-menembak', fired && world.stats.shotsFired > 0, `tembakan ${world.stats.shotsFired}, musuh HP ${foe.hp}/${hpBefore}`);
    check('meriam-merusak', foe.hp < hpBefore || world.stats.sunk > 0, `HP musuh ${hpBefore} → ${foe.hp}, tenggelam ${world.stats.sunk}`);

    // Dagang di Banda: beli lalu jual pala, beli upgrade.
    ship.x = 2250; ship.y = 900;
    world.wasDocked = false;
    stepWorld(world, { left: false, right: false, up: false, down: false, fire: null }, STEP);
    check('sandar-banda', Boolean(world.dockedPort && world.dockedPort.id === 'banda'), `pelabuhan: ${world.dockedPort ? world.dockedPort.name : 'tidak ada'}`);
    const walletBefore = ship.wallet;
    const bought = buySpice(world, 'pala', 10);
    check('beli-pala', bought.ok && ship.cargo.pala === 10 && ship.wallet === walletBefore - 240, bought.reason);
    const sold = sellSpice(world, 'pala', 10);
    check('jual-pala', sold.ok && ship.cargo.pala === 0 && ship.wallet > walletBefore - 240, sold.reason);

    const up = buyUpgrade(world, 'bekal');
    check('beli-upgrade', up.ok && ship.upgrades.includes('bekal'), up.reason);


    // Rute: sandar di Malaka saat rute 3 aktif (Banda→Malaka).
    ship.routeIndex = 2; ship.routesDone = 2;
    ship.x = 350; ship.y = 500;
    world.wasDocked = false;
    stepWorld(world, { left: false, right: false, up: false, down: false, fire: null }, STEP);
    check('rute-selesai', ship.routesDone === 3 && ship.routeIndex === 3, `rute selesai ${ship.routesDone}/5, aktif ${ship.routeIndex + 1}`);

    // Angin berubah saat timer habis.
    const windBefore = world.wind.index;
    world.wind.timer = world.wind.nextChange - 0.01;
    stepWorld(world, { left: false, right: false, up: false, down: false, fire: null }, STEP);
    stepWorld(world, { left: false, right: false, up: false, down: false, fire: null }, STEP);
    check('angin-berubah', world.wind.index !== windBefore, `angin ${windBefore} → ${world.wind.index}`);

    // Ramalan angin: perubahan menerapkan ramalan yang sudah direncanakan.
    const f0 = world.wind.next ? { ...world.wind.next } : null;
    world.wind.timer = world.wind.nextChange - 0.01;
    stepWorld(world, { left: false, right: false, up: false, down: false, fire: null }, STEP);
    stepWorld(world, { left: false, right: false, up: false, down: false, fire: null }, STEP);
    check('angin-ramalan', Boolean(f0) && world.wind.index === f0.index && world.wind.speedKn === f0.speedKn && world.wind.nextChange >= 120 && world.wind.nextChange <= 180,
      `ramalan ${JSON.stringify(f0)} diterapkan (angin → ${world.wind.index}, interval ${Math.round(world.wind.nextChange)} dtk)`);

    // Dorongan terasa berlayar: laju melawan angin JAUH lebih kecil daripada
    // searah angin (bukan motor dengan lantai tetap).
    setWind(world, 0, 14);
    const measureSpeed = (heading) => {
      ship.x = 1300; ship.y = 900; ship.heading = heading; ship.speed = 0; ship.sailTrim = 0.8;
      for (let i = 0; i < 300; i += 1) {
        stepWorld(world, { left: false, right: false, up: true, down: false, fire: null }, STEP);
      }
      return ship.speed;
    };
    const speedUpwind = measureSpeed(world.wind.from);
    const speedDownwind = measureSpeed(world.wind.from + Math.PI);
    check('dorong-terasa-berlayar', speedDownwind > speedUpwind * 1.5,
      `melawan angin ${Math.round(speedUpwind)} px/dtk vs searah angin ${Math.round(speedDownwind)} px/dtk`);

    // Kapal tetap bergerak dari diam TANPA menahan ▲ (tuntutan pemilik 30 Nov).
    resetWorld(world, 11);
    startGame(world);
    const bx0 = world.ship.x; const by0 = world.ship.y;
    for (let i = 0; i < 600; i += 1) {
      stepWorld(world, { left: false, right: false, up: false, down: false, fire: null }, STEP);
    }
    const movedNoUp = distance(bx0, by0, world.ship.x, world.ship.y);
    check('berlayar-tanpa-up', movedNoUp > 200, `kapal bergerak ${Math.round(movedNoUp)} px dalam 10 detik tanpa ▲`);

    // Amunisi: tiap broadside mengurangi 8 bola; habis -> tembakan ditolak.
    resetWorld(world, 11);
    startGame(world);
    world.ship.ammo = 24;
    let okShots = 0;
    for (let k = 0; k < 3; k += 1) {
      if (fireBroadside(world, 'right').ok) okShots += 1;
      world.cannons.right = 0;
    }
    const emptyShot = fireBroadside(world, 'right');
    check('amunisi-berkurang', okShots === 3 && world.ship.ammo === 0 && !emptyShot.ok,
      `3 broadside berhasil (24→0 bola), ke-4 ditolak: ${emptyShot.reason}`);

    // Amunisi terisi ulang saat bersandar (+8/dtk).
    world.ship.ammo = 0;
    world.ship.x = 2250; world.ship.y = 900;
    world.wasDocked = false;
    stepWorld(world, { left: false, right: false, up: false, down: false, fire: null }, STEP);
    const dockId = world.dockedPort ? world.dockedPort.id : null;
    for (let i = 0; i < 60; i += 1) {
      stepWorld(world, { left: false, right: false, up: false, down: false, fire: null }, STEP);
    }
    check('amunisi-isi-ulang', dockId === 'banda' && world.ship.ammo >= 5,
      `bersandar ${dockId}, amunisi 0 → ${Math.floor(world.ship.ammo)} dalam 1 dtk`);

    // Save/load: progres kembali setelah reset (localStorage; di Node
    // dipolyfill memori supaya cek ini tetap nyata).
    if (typeof localStorage === 'undefined') {
      globalThis.localStorage = {
        _d: {},
        getItem(k) { return this._d[k] ?? null; },
        setItem(k, v) { this._d[k] = String(v); },
        removeItem(k) { delete this._d[k]; },
      };
    }
    world.ship.wallet = 9876;
    world.ship.upgrades = ['layar', 'meriam'];
    world.ship.routesDone = 2;
    world.ship.routeIndex = 2;
    const saved = saveGame(world);
    const loaded = loadSave();
    resetWorld(world, 11);
    const applied = loaded ? applySave(world, loaded) : false;
    check('simpan-muat', saved && applied && world.ship.wallet === 9876 && world.ship.upgrades.includes('meriam') && world.ship.routesDone === 2,
      `save ${saved}, load ${Boolean(loaded)}, dompet kembali ${world.ship.wallet}, upgrade ${world.ship.upgrades.join('+')}, rute ${world.ship.routesDone}`);

    // Tutorial: beli -> sampai pelabuhan lain -> jual -> selesai.
    resetWorld(world, 11);
    startGame(world);
    world.ship.x = 2250; world.ship.y = 900;
    world.wasDocked = false;
    stepWorld(world, { left: false, right: false, up: false, down: false, fire: null }, STEP);
    buySpice(world, 'pala', 10);
    stepWorld(world, { left: false, right: false, up: false, down: false, fire: null }, STEP);
    const tutStep1 = world.tutorial.step;
    world.ship.x = 2050; world.ship.y = 300;
    world.wasDocked = false;
    stepWorld(world, { left: false, right: false, up: false, down: false, fire: null }, STEP);
    const tutStep2 = world.tutorial.step;
    sellSpice(world, 'pala', 10);
    stepWorld(world, { left: false, right: false, up: false, down: false, fire: null }, STEP);
    check('tutorial-maju', tutStep1 === 1 && tutStep2 === 2 && world.tutorial.done,
      `langkah 0→${tutStep1} (beli) →${tutStep2} (tiba) → selesai: ${world.tutorial.done}`);

    // Waypoint: bertahan saat jauh, terhapus saat kapal sampai (<120).
    world.waypoint = { x: 500, y: 500 };
    stepWorld(world, { left: false, right: false, up: false, down: false, fire: null }, STEP);
    const wpHeld = world.waypoint !== null;
    world.ship.x = 500; world.ship.y = 500;
    stepWorld(world, { left: false, right: false, up: false, down: false, fire: null }, STEP);
    check('waypoint-ditetapkan', wpHeld && world.waypoint === null,
      `waypoint bertahan saat jauh: ${wpHeld}, terhapus saat sampai: ${world.waypoint === null}`);

    // v7: musuh pintar — patroli, mengejar, menembak balik.
    resetWorld(world, 11);
    startGame(world);
    world.ship.cargo = { pala: 0, cengkih: 0, lada: 0 };
    world.ship.wallet = 2400;
    const patroller = spawnEnemy(world, 'prau', 400, 400);
    for (let i = 0; i < 300; i += 1) {
      stepWorld(world, { left: false, right: false, up: false, down: false, fire: null }, STEP);
    }
    check('musuh-patroli', patroller.state === 'patrol',
      `prau jauh + kapal kosong -> ${patroller.state}`);

    // Mengejar: pemain bawa muatan + fregat dalam jarak aggro -> mendekat.
    world.ship.cargo.pala = 50;
    const hunter = spawnEnemy(world, 'fregat', world.ship.x + 400, world.ship.y);
    const d0 = distance(hunter.x, hunter.y, world.ship.x, world.ship.y);
    for (let i = 0; i < 300; i += 1) {
      stepWorld(world, { left: false, right: false, up: false, down: false, fire: null }, STEP);
    }
    const d1 = distance(hunter.x, hunter.y, world.ship.x, world.ship.y);
    check('musuh-mengejar', (hunter.state === 'chase' || hunter.state === 'attack') && d1 < d0,
      `fregat ${hunter.state}, jarak ${Math.round(d0)} -> ${Math.round(d1)}`);

    // Menembak balik: fregat dalam jarak broadside + reload 0 -> peluru
    // musuh muncul + getar layar.
    const gunner = spawnEnemy(world, 'fregat', world.ship.x + 250, world.ship.y);
    gunner.heading = Math.atan2(world.ship.y - gunner.y, world.ship.x - gunner.x) + Math.PI / 2;
    gunner.reload = 0;
    let firedBack = false;
    let shook = false;
    for (let i = 0; i < 600; i += 1) {
      stepWorld(world, { left: false, right: false, up: false, down: false, fire: null }, STEP);
      if (world.cannonballs.some((b) => !b.fromPlayer)) firedBack = true;
      if (world.shake > 0) shook = true;
      if (firedBack && shook) break;
    }
    check('musuh-menembak-balik', firedBack && shook,
      `peluru musuh muncul: ${firedBack}, getar layar: ${shook}, lambung ${Math.round(world.ship.hull)}`);

    // v7: menang — dompet mencapai 10.000 -> layar kemenangan.
    resetWorld(world, 11);
    startGame(world);
    world.ship.wallet = 10000;
    stepWorld(world, { left: false, right: false, up: false, down: false, fire: null }, STEP);
    check('menang-10000', world.screen === 'end' && world.victory === true && world.gameOver === true,
      `dompet 10.000 -> layar ${world.screen}, victory ${world.victory}`);

    // v7: kalah — lambung 0 -> layar karam.
    resetWorld(world, 11);
    startGame(world);
    world.ship.hull = 0;
    stepWorld(world, { left: false, right: false, up: false, down: false, fire: null }, STEP);
    check('kalah-kapal-karam', world.screen === 'end' && world.victory === false && world.gameOver === true,
      `lambung 0 -> layar ${world.screen}, victory ${world.victory}`);

    // Menang seketika saat penjualan terakhir terjadi ketika panel dagang terbuka.
    resetWorld(world, 11);
    startGame(world);
    world.ship.x = 2250; world.ship.y = 900; world.wasDocked = false;
    stepWorld(world, { left: false, right: false, up: false, down: false, fire: null }, STEP);
    openTrade(world);
    world.ship.wallet = 9990;
    world.ship.cargo.pala = 1;
    const tradeWin = sellSpice(world, 'pala', 1);
    check('menang-dari-dagang', tradeWin.ok && world.screen === 'end' && world.victory === true && world.gameOver === true,
      `jual terakhir -> layar ${world.screen}, victory ${world.victory}, gameOver ${world.gameOver}`);

    // Rampasan fregat: cargo 60 menghasilkan tepat 280 keping.
    resetWorld(world, 11);
    startGame(world);
    const lootFregat = spawnEnemy(world, 'fregat', world.ship.x + 100, world.ship.y);
    const lootBefore = world.ship.wallet;
    lootFregat.hp = 1;
    const sunkFregat = damageEnemy(world, lootFregat, 1);
    check('rampasan-fregat-280', sunkFregat && world.ship.wallet - lootBefore === 280 && world.message.includes('rampasan 280'),
      `delta dompet ${world.ship.wallet - lootBefore}, pesan ${world.message}`);

    // --- v7.3: musuh terkoordinasi (pack hunting) ---
    resetWorld(world, 21);
    startGame(world);
    world.ship.sailTrim = 0.3;
    world.ship.cargo.pala = 50;
    world.ship.wallet = 6000;
    // Pemburu: fregat 250 unit dari pemain -> MENYERANG.
    // Kawan: fregat 500 unit dari pemain (di luar aggro sendiri 480, tapi
    // dalam jangkauan kawanan 480*1,6=768) dan 250 unit dari pemburu.
    const packHunter = spawnEnemy(world, 'fregat', world.ship.x + 250, world.ship.y);
    const packMate = spawnEnemy(world, 'fregat', world.ship.x + 500, world.ship.y);
    for (let i = 0; i < 120; i += 1) stepWorld(world, noInput(), STEP);
    check('musuh-berburu-kawanan', (packHunter.state === 'chase' || packHunter.state === 'attack') && (packMate.state === 'chase' || packMate.state === 'attack'), `pemburu ${packHunter.state}, kawan ${packMate.state}`);

    // --- v7.3: musuh yang lari memanggil bantuan ---
    resetWorld(world, 22);
    startGame(world);
    world.ship.sailTrim = 0.3;
    world.ship.cargo.pala = 50;
    world.ship.wallet = 6000;
    const fleeing = spawnEnemy(world, 'fregat', world.ship.x + 300, world.ship.y);
    fleeing.hp = 10; // di bawah fleeAt (22,5) -> MELARIKAN DIRI
    const ally = spawnEnemy(world, 'prau', world.ship.x + 450, world.ship.y);
    for (let i = 0; i < 90; i += 1) stepWorld(world, noInput(), STEP);
    check('musuh-panggilan-bantuan', fleeing.state === 'flee' && ally.state === 'chase', `lari ${fleeing.state}, sekutu ${ally.state}`);

    // --- v7.3: angka damage melayang ---
    resetWorld(world, 23);
    startGame(world);
    const dmgFoe = spawnEnemy(world, 'fregat', world.ship.x + 100, world.ship.y);
    dmgFoe.hp = 90;
    const nBefore = world.damageNumbers.length;
    damageEnemy(world, dmgFoe, 10);
    check('damage-melayang', world.damageNumbers.length === nBefore + 1 && world.damageNumbers[world.damageNumbers.length - 1].text === '-10', `angka ${world.damageNumbers.length}`);

    // --- v7.3: kapal tenggelam (animasi, bukan hilang seketika) ---
    resetWorld(world, 24);
    startGame(world);
    const sinkFoe = spawnEnemy(world, 'fregat', world.ship.x + 100, world.ship.y);
    sinkFoe.hp = 1;
    const sunkBefore = world.stats.sunk;
    const killedSink = damageEnemy(world, sinkFoe, 1);
    const sinkingFlag = sinkFoe.sinking === true && sinkFoe.state === 'sinking';
    for (let i = 0; i < 120; i += 1) stepWorld(world, noInput(), STEP);
    check('kapal-tenggelam', killedSink && sinkingFlag && !world.enemies.includes(sinkFoe) && world.stats.sunk === sunkBefore + 1, `tenggelam ${sinkFoe.sinking}, dihapus ${!world.enemies.includes(sinkFoe)}, sunk ${world.stats.sunk}`);

    // --- v7.3: audio — tombol mute membisu/menyalakan ---
    const muteBtn = document.getElementById('mutebtn');
    muteBtn.click();
    const mutedNow = window.__audio ? window.__audio().muted : null;
    const muteOff = muteBtn.textContent === 'SUARA: OFF' && mutedNow === true;
    muteBtn.click();
    const mutedBack = window.__audio ? window.__audio().muted : null;
    check('audio-mute', muteOff && muteBtn.textContent === 'SUARA: ON' && mutedBack === false, `label ${muteBtn.textContent}, muted ${mutedBack}`);

    // --- v7.3: kualitas — toggle mengubah pixel ratio ---
    const qualityBtn = document.getElementById('qualitybtn');
    const q0 = window.__quality ? window.__quality() : null;
    qualityBtn.click();
    const q1 = window.__quality ? window.__quality() : null;
    const lowOk = q1 && q1.quality === 'rendah' && q1.pixelRatio === 0.75;
    qualityBtn.click();
    const q2 = window.__quality ? window.__quality() : null;
    check('kualitas-toggle', q0 && q0.quality === 'tinggi' && lowOk && q2 && q2.quality === 'tinggi' && q2.pixelRatio === q0.pixelRatio, `tinggi ${q0 && q0.pixelRatio} -> rendah ${q1 && q1.pixelRatio} -> tinggi ${q2 && q2.pixelRatio}`);
  } catch (err) {
    checks.push({ name: 'exception', ok: false, detail: String(err && err.message ? err.message : err) });
  }
  return { passed: checks.every((c) => c.ok), checks };
}
