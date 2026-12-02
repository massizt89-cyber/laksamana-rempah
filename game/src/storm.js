// Badai + karang + pusaran: pengubah rute di laut terbuka.
// Laut bisa dijelajahi ke segala arah; bahaya bergerak dan terlihat jelas di peta.
import { clamp, distance, randomRange } from './random.js';

export function createHazards(rng, worldWidth, worldHeight) {
  const storms = [];
  for (let i = 0; i < 2; i += 1) {
    storms.push({
      x: randomRange(rng, 400, worldWidth - 400),
      y: randomRange(rng, 400, worldHeight - 400),
      r: 150, angle: randomRange(rng, 0, Math.PI * 2),
      vx: randomRange(rng, -14, 14), vy: randomRange(rng, -10, 10),
    });
  }
  const reefs = [];
  const reefSpots = [[700, 950], [1200, 500], [1750, 1250], [950, 1250], [2100, 1350], [450, 950]];
  for (const [x, y] of reefSpots) {
    reefs.push({ x: x + randomRange(rng, -40, 40), y: y + randomRange(rng, -40, 40), r: 46 });
  }
  const whirlpool = { x: worldWidth * 0.62, y: worldHeight * 0.42, r: 110 };
  return { storms, reefs, whirlpool };
}

export function updateStorms(hazards, dt, worldWidth, worldHeight) {
  for (const s of hazards.storms) {
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.angle += dt * 0.9;
    if (s.x < 150 || s.x > worldWidth - 150) s.vx *= -1;
    if (s.y < 150 || s.y > worldHeight - 150) s.vy *= -1;
    s.x = clamp(s.x, 150, worldWidth - 150);
    s.y = clamp(s.y, 150, worldHeight - 150);
  }
}

// Terapkan efek bahaya pada kapal: badai melambatkan + merusak, karang melukai saat
// menabrak, pusaran menarik kapal ke pusatnya. Kembalikan pesan bila ada efek.
export function applyHazards(state, ship, dt) {
  const hazards = state.hazards;
  let message = null;
  for (const s of hazards.storms) {
    if (distance(ship.x, ship.y, s.x, s.y) < s.r) {
      ship.stormSlow = 0.55;
      ship.hullDamageTimer = (ship.hullDamageTimer || 0) + dt;
      if (ship.hullDamageTimer > 1.5) {
        ship.hullDamageTimer = 0;
        ship.hull = Math.max(1, ship.hull - 2);
        message = 'BADAI! Lambung rusak, cari jalan keluar!';
      }
    }
  }
  for (const r of hazards.reefs) {
    if (distance(ship.x, ship.y, r.x, r.y) < r.r + 14) {
      const away = Math.atan2(ship.y - r.y, ship.x - r.x);
      ship.x += Math.cos(away) * 60 * dt;
      ship.y += Math.sin(away) * 60 * dt;
      ship.reefTimer = (ship.reefTimer || 0) + dt;
      if (ship.reefTimer > 1) {
        ship.reefTimer = 0;
        ship.hull = Math.max(1, ship.hull - 5);
        message = 'KARANG! Lambung tergores!';
      }
    }
  }
  const w = hazards.whirlpool;
  const d = distance(ship.x, ship.y, w.x, w.y);
  if (d < w.r * 1.6 && d > 10) {
    const pull = (1 - d / (w.r * 1.6)) * 46;
    const toward = Math.atan2(w.y - ship.y, w.x - ship.x);
    ship.x += Math.cos(toward) * pull * dt;
    ship.y += Math.sin(toward) * pull * dt;
    if (d < w.r * 0.5) message = 'PUSARAN! Kemudikan keluar!';
  }
  return message;
}
