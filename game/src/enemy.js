// Tiga kelas kapal musuh bersiluet beda. Layar musuh terlihat di horizon
// (tepi peta / panah tepi layar) sebelum mereka mendekat.
// v7: state machine per musuh — PATROLI (berlayar antar titik), MENGEJAR
// (kejar pemain kaya dalam jarak aggro), MENYERANG (jaga jarak broadside +
// tembak balik), MELARIKAN DIRI (HP rendah). Beda agresi per kelas:
// Perahu Dagang pengecut (lari di 40% HP, aggro pendek), Fregat Belanda
// mengejar + broadside, Kapal Perang Portugis pemburu agresif (aggro jauh,
// lari hanya di 15% HP). Musuh hanya memburu kapal yang membawa muatan
// atau emas — kapal kosong diabaikan (patroli lewat).
import { ENEMY_CLASSES } from './config.js';
import { angleDifference, clamp, distance, randomRange } from './random.js';
import { arcSideForTarget } from './cannon.js';
import { cargoLoad } from './cargo.js';
import { checkWin } from './world.js';

let enemyId = 0;

export function enemyStateLabel(state) {
  if (state === 'chase') return 'MENGEJAR!';
  if (state === 'attack') return 'MENYERANG!';
  if (state === 'flee') return 'MELARIKAN DIRI';
  if (state === 'sinking') return 'TENGGELAM!';
  return '';
}

export function spawnEnemy(state, classId, x, y) {
  const def = ENEMY_CLASSES[classId];
  enemyId += 1;
  // Titik patroli: posisi muncul + satu titik acak ±260 unit (dijepit peta).
  const bx = clamp(x + randomRange(state.rng, -260, 260), 60, state.worldWidth - 60);
  const by = clamp(y + randomRange(state.rng, -260, 260), 60, state.worldHeight - 60);
  const enemy = {
    id: enemyId, classId, name: def.name,
    x, y, heading: Math.atan2(state.ship.y - y, state.ship.x - x),
    hp: def.hp, maxHp: def.hp, speed: def.speed, cannons: def.cannons,
    damage: def.damage, score: def.score, cargo: def.cargo, range: def.range,
    aggro: def.aggro, fleeAt: def.fleeAt,
    reload: randomRange(state.rng, 1, 3), state: 'patrol', smoke: 0,
    // v7.3: tenggelam — animasi setelah HP 0 (bukan hilang seketika).
    sinking: false, sinkTimer: 0, sinkFx: 0,
    patrolA: { x, y }, patrolB: { x: bx, y: by }, patrolTarget: 'B',
  };
  state.enemies.push(enemy);
  return enemy;
}

// Musuh muncul dari horizon: tepi peta, jauh dari kapal pemain.
export function spawnEnemyAtHorizon(state, classId) {
  const margin = 120;
  const side = Math.floor(state.rng() * 4);
  let x; let y;
  if (side === 0) { x = randomRange(state.rng, margin, state.worldWidth - margin); y = margin; }
  else if (side === 1) { x = randomRange(state.rng, margin, state.worldWidth - margin); y = state.worldHeight - margin; }
  else if (side === 2) { x = margin; y = randomRange(state.rng, margin, state.worldHeight - margin); }
  else { x = state.worldWidth - margin; y = randomRange(state.rng, margin, state.worldHeight - margin); }
  return spawnEnemy(state, classId, x, y);
}

// v7.3: koordinasi kawanan — sinyal dari musuh lain di sekitar.
// Pack: musuh sekelas dalam 700 unit yang sedang MENGEJAR/MENYERANG ikut
// mengejar (dalam jangkauan kawanan aggro*1,6 dari pemain).
// Distress: musuh yang MELARIKAN DIRI memanggil bantuan — sekutu TERDEKAT
// dari yang lari (dalam 900) ikut mengejar.
function packSignal(state, enemy, d) {
  if (d > enemy.aggro * 1.6) return false;
  for (const other of state.enemies) {
    if (other === enemy || other.hp <= 0 || other.sinking) continue;
    const od = distance(enemy.x, enemy.y, other.x, other.y);
    if ((other.state === 'chase' || other.state === 'attack') && other.classId === enemy.classId && od < 700) return true;
    if (other.state === 'flee' && od < 900) {
      let nearest = null; let nd = Infinity;
      for (const ally of state.enemies) {
        if (ally === other || ally.hp <= 0 || ally.sinking || ally.state === 'flee') continue;
        const ad = distance(other.x, other.y, ally.x, ally.y);
        if (ad < nd) { nd = ad; nearest = ally; }
      }
      if (nearest === enemy) return true;
    }
  }
  return false;
}

export function updateEnemy(state, enemy, dt) {
  const ship = state.ship;
  const d = distance(enemy.x, enemy.y, ship.x, ship.y);
  // Kapal "kaya" = bawa muatan atau dompet tebal — itulah yang diburu musuh.
  const wealthy = cargoLoad(ship.cargo) > 0 || ship.wallet >= 5000;
  if (enemy.hp < enemy.maxHp * enemy.fleeAt) enemy.state = 'flee';
  else if (wealthy && d < enemy.range * 1.15) enemy.state = 'attack';
  else if (wealthy && d < enemy.aggro) enemy.state = 'chase';
  else if (wealthy && packSignal(state, enemy, d)) enemy.state = 'chase';
  else enemy.state = 'patrol';

  let wantHeading;
  let speedMul = 1;
  if (enemy.state === 'flee') {
    wantHeading = Math.atan2(enemy.y - ship.y, enemy.x - ship.x);
    speedMul = 1.15;
  } else if (enemy.state === 'attack') {
    // Jaga jarak broadside: haluan tegak lurus garis ke pemain.
    const toPlayer = Math.atan2(ship.y - enemy.y, ship.x - enemy.x);
    wantHeading = toPlayer + Math.PI / 2;
    if (d > enemy.range) wantHeading = toPlayer;
    if (d < enemy.range * 0.6) wantHeading = toPlayer - Math.PI / 2;
  } else if (enemy.state === 'chase') {
    wantHeading = Math.atan2(ship.y - enemy.y, ship.x - enemy.x);
  } else {
    // Patroli: berlayar santai antar dua titik, ganti arah bila sampai.
    const target = enemy.patrolTarget === 'B' ? enemy.patrolB : enemy.patrolA;
    if (distance(enemy.x, enemy.y, target.x, target.y) < 60) {
      enemy.patrolTarget = enemy.patrolTarget === 'B' ? 'A' : 'B';
    }
    const t = enemy.patrolTarget === 'B' ? enemy.patrolB : enemy.patrolA;
    wantHeading = Math.atan2(t.y - enemy.y, t.x - enemy.x);
    speedMul = 0.6;
  }
  const turn = clamp(angleDifference(wantHeading, enemy.heading), -1.2 * dt, 1.2 * dt);
  enemy.heading += turn;
  const speed = enemy.speed * speedMul;
  enemy.x += Math.cos(enemy.heading) * speed * dt;
  enemy.y += Math.sin(enemy.heading) * speed * dt;
  enemy.x = clamp(enemy.x, 40, state.worldWidth - 40);
  enemy.y = clamp(enemy.y, 40, state.worldHeight - 40);

  // Musuh menembak bila pemain masuk busur meriam mereka.
  enemy.reload -= dt;
  if (enemy.reload <= 0 && enemy.state === 'attack') {
    const side = arcSideForTarget(enemy, ship.x, ship.y);
    if (side) {
      enemy.reload = 4 + state.rng() * 2;
      const baseAngle = enemy.heading + (side === 'right' ? Math.PI / 2 : -Math.PI / 2);
      for (let i = 0; i < Math.min(4, enemy.cannons); i += 1) {
        const a = baseAngle + (i - 1.5) * 0.05;
        state.cannonballs.push({
          x: enemy.x + Math.cos(a) * 22, y: enemy.y + Math.sin(a) * 22,
          vx: Math.cos(a) * 380, vy: Math.sin(a) * 380,
          life: 1.2, damage: enemy.damage, fromPlayer: false,
        });
      }
      state.smokes.push({ x: enemy.x, y: enemy.y, life: 0.7, max: 0.7, size: 12 });
      // Tembakan balik TERLIHAT: peringatan + getar layar (render pakai
      // world.shake; 0 saat tidak ada — screenshot staging tidak kena).
      state.message = 'KAPAL MUSUH MENEMBAK! Jaga lambungmu!';
      state.messageTimer = 2;
      state.shake = 0.4;
    } else {
      enemy.reload = 0.5;
    }
  }
  if (enemy.smoke > 0) enemy.smoke -= dt;
}

export function damageEnemy(state, enemy, damage) {
  enemy.hp -= damage;
  enemy.smoke = 0.4;
  // v7.3: angka damage melayang di atas kapal musuh (dirender dari
  // state.damageNumbers; meluruh di stepWorld seperti asap/cipratan).
  if (state.damageNumbers) {
    state.damageNumbers.push({ x: enemy.x, y: enemy.y, text: `-${damage}`, life: 1, max: 1 });
    if (state.damageNumbers.length > 12) state.damageNumbers.shift();
  }
  if (enemy.hp <= 0) {
    state.ship.score += enemy.score;
    state.stats.sunk += 1;
    const bonus = enemy.classId === 'prau' ? 100 : enemy.classId === 'fregat' ? 250 : 500;
    const loot = Math.floor(enemy.cargo / 2) + bonus;
    state.ship.wallet += loot;
    checkWin(state);
    state.message = `${enemy.name} tenggelam! +${enemy.score} skor, rampasan ${loot} keping`;
    state.messageTimer = 3;
    // v7.3: kapal TIDAK hilang seketika — animasi tenggelam (miring +
    // turun + buih) selama 1,6 dtk; stepWorld menghapusnya setelah itu.
    // Skor/rampasan sudah diberikan sekali di sini, bukan saat dihapus.
    enemy.sinking = true;
    enemy.sinkTimer = 1.6;
    enemy.sinkFx = 0;
    enemy.state = 'sinking';
    return true;
  }
  return false;
}
