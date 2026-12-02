// Lima pelabuhan bernama + route planner bernomor 1-5 (par time + risiko),
// jual-beli rempah, dan 8 upgrade kapal.
import { PORTS, ROUTES, UPGRADES } from './config.js';
import { distance } from './random.js';

export const DOCK_RADIUS = 130;

export function portById(id) {
  return PORTS.find((p) => p.id === id);
}

export function nearestPort(state) {
  let best = null;
  for (const p of PORTS) {
    const d = distance(state.ship.x, state.ship.y, p.x, p.y);
    if (!best || d < best.d) best = { port: p, d };
  }
  return best;
}

export function canDock(state) {
  const near = nearestPort(state);
  return near && near.d <= DOCK_RADIUS ? near.port : null;
}

export function currentRoute(state) {
  return ROUTES[state.ship.routeIndex] || null;
}

export function routeTargetPort(state) {
  const route = currentRoute(state);
  if (!route) return null;
  return PORTS.find((p) => p.name === route.to) || null;
}

// Selesaikan rute saat bersandar di pelabuhan tujuan rute aktif.
export function checkRouteCompletion(state) {
  const route = currentRoute(state);
  const port = state.dockedPort;
  if (!route || !port || port.name !== route.to) return false;
  const ship = state.ship;
  ship.routesDone += 1;
  ship.routeIndex += 1;
  ship.score += 150;
  state.stats.routesDone = ship.routesDone;
  if (ship.routeIndex >= ROUTES.length) {
    state.screen = 'end';
    state.victory = true;
    state.message = 'Armada Nusantara menyelesaikan 5 rute dagang!';
    state.messageTimer = 5;
  } else {
    const next = ROUTES[ship.routeIndex];
    state.message = `Rute ${route.n} selesai! +150 skor. Rute ${next.n}: ${next.from} → ${next.to}`;
    state.messageTimer = 4;
  }
  return true;
}

export function buyUpgrade(state, upgradeId) {
  const ship = state.ship;
  const up = UPGRADES.find((u) => u.id === upgradeId);
  if (!up) return { ok: false, reason: 'Upgrade tidak ada' };
  if (ship.upgrades.includes(upgradeId)) return { ok: false, reason: 'Sudah dibeli' };
  if (ship.wallet < up.cost) return { ok: false, reason: 'Dompet tidak cukup' };
  ship.wallet -= up.cost;
  ship.upgrades.push(upgradeId);
  applyUpgrade(ship, upgradeId);
  return { ok: true, reason: `Upgrade dibeli: ${up.name}` };
}

export function applyUpgrade(ship, upgradeId) {
  if (upgradeId === 'lambung') { ship.maxHull += 50; ship.hull += 50; }
  if (upgradeId === 'kru') { ship.maxCrew += 6; ship.crew = Math.min(ship.maxCrew, ship.crew + 6); }
  if (upgradeId === 'bekal') { ship.provisions += 6; }
}

export function listUpgrades() {
  return UPGRADES;
}

export function listRoutes() {
  return ROUTES;
}
