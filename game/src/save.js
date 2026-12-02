// Save/load progres ke localStorage (dompet, upgrade, rute, muatan, lambung,
// kru, bekal, skor, posisi + amunisi). Versi save v6 — save v5 tidak ada.
// Muat HANYA lewat tombol LANJUTKAN di layar judul; staging screenshot dan
// self-test tidak pernah memuat save otomatis.
const SAVE_KEY = 'laksamana-rempah-save-v6';

function storageAvailable() {
  try {
    return typeof localStorage !== 'undefined' && localStorage !== null;
  } catch {
    return false;
  }
}

export function saveGame(world) {
  if (!storageAvailable()) return false;
  try {
    const s = world.ship;
    const data = {
      v: 6,
      wallet: s.wallet,
      upgrades: [...s.upgrades],
      routesDone: s.routesDone,
      routeIndex: s.routeIndex,
      cargo: { ...s.cargo },
      hull: s.hull,
      maxHull: s.maxHull,
      crew: s.crew,
      maxCrew: s.maxCrew,
      provisions: s.provisions,
      score: s.score,
      x: s.x,
      y: s.y,
      heading: s.heading,
      ammo: Math.floor(s.ammo),
      savedAt: Date.now(),
    };
    localStorage.setItem(SAVE_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function loadSave() {
  if (!storageAvailable()) return null;
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw);
    if (!d || d.v !== 6) return null;
    return d;
  } catch {
    return null;
  }
}

export function clearSave() {
  if (!storageAvailable()) return;
  try { localStorage.removeItem(SAVE_KEY); } catch { /* abaikan */ }
}

export function applySave(world, d) {
  if (!d) return false;
  const s = world.ship;
  s.wallet = d.wallet;
  s.upgrades = [...d.upgrades];
  s.routesDone = d.routesDone;
  s.routeIndex = d.routeIndex;
  s.cargo = { ...d.cargo };
  s.hull = d.hull;
  s.maxHull = d.maxHull;
  s.crew = d.crew;
  s.maxCrew = d.maxCrew;
  s.provisions = d.provisions;
  s.score = d.score;
  s.x = d.x;
  s.y = d.y;
  s.heading = d.heading;
  s.ammo = d.ammo;
  world.stats.routesDone = d.routesDone;
  return true;
}
