// Muatan vs kecepatan vs meriam: tiga rempah bernama, harga beda per pelabuhan,
// muatan berat memperlambat kapal, meriam banyak butuh kru banyak,
// kru banyak membuat bekal cepat habis.
import { PRICES, SPICES } from './config.js';
import { clamp } from './random.js';
import { checkWin } from './world.js';

export function createCargo() {
  return { pala: 0, cengkih: 0, lada: 0 };
}

export function cargoLoad(cargo) {
  return cargo.pala + cargo.cengkih + cargo.lada;
}

export function spicePrice(portId, spiceId) {
  return PRICES[portId][spiceId];
}

export function spiceName(spiceId) {
  return SPICES.find((s) => s.id === spiceId).name;
}

// Faktor lambat karena muatan: penuh = 35% lebih lambat.
export function loadSpeedFactor(cargo, capacity) {
  const ratio = capacity > 0 ? cargoLoad(cargo) / capacity : 0;
  return 1 - 0.35 * clamp(ratio, 0, 1);
}

// Beli rempah di pelabuhan. Kembalikan {ok, reason}.
export function buySpice(state, spiceId, amount) {
  const ship = state.ship;
  const port = state.dockedPort;
  if (!port) return { ok: false, reason: 'Tidak sedang bersandar' };
  const price = spicePrice(port.id, spiceId);
  const cost = price * amount;
  if (ship.wallet < cost) return { ok: false, reason: 'Dompet tidak cukup' };
  if (cargoLoad(ship.cargo) + amount > ship.capacity) return { ok: false, reason: 'Muatan penuh' };
  ship.wallet -= cost;
  ship.cargo[spiceId] += amount;
  state.stats.traded += amount;
  return { ok: true, reason: `Beli ${amount} ${spiceName(spiceId)} @ ${price}` };
}

// Jual rempah di pelabuhan (dapat 95% harga pelabuhan).
export function sellSpice(state, spiceId, amount) {
  const ship = state.ship;
  const port = state.dockedPort;
  if (!port) return { ok: false, reason: 'Tidak sedang bersandar' };
  const held = ship.cargo[spiceId];
  const sell = Math.min(amount, held);
  if (sell <= 0) return { ok: false, reason: 'Tidak ada muatan itu' };
  const price = Math.max(1, Math.floor(spicePrice(port.id, spiceId) * 0.95));
  const gain = price * sell;
  ship.wallet += gain;
  ship.cargo[spiceId] -= sell;
  state.stats.traded += sell;
  state.stats.profit += gain;
  checkWin(state);
  return { ok: true, reason: `Jual ${sell} ${spiceName(spiceId)} @ ${price}` };
}

// Bekal berkurang seiring waktu; kru banyak = bekal lebih cepat habis.
export function drainProvisions(ship, dt) {
  ship.provisionTimer = (ship.provisionTimer || 0) + dt;
  const daySeconds = 60;
  if (ship.provisionTimer >= daySeconds) {
    ship.provisionTimer -= daySeconds;
    const days = Math.max(1, Math.round(ship.crew / 12));
    ship.provisions = Math.max(0, ship.provisions - days);
    if (ship.provisions <= 0) return 'BEKAL HABIS — kru kelaparan, kecepatan -50%';
  }
  return null;
}

// Meriam butuh kru: tiap 2 meriam butuh 1 kru siaga. Kembalikan true bila kru cukup.
export function crewEnoughForCannons(ship) {
  return ship.crew >= Math.ceil(ship.cannons / 2);
}
