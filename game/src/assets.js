// Sprite kapal v4: gambar hasil generate (bukan tiruan kode), dipotong rembg
// u2net dan dinormalisasi haluan ke +X. Dimuat sekali saat boot; bila ada yang
// gagal dimuat, game jatuh kembali ke gambar kode (drawShipShape lama).
const SPRITE_FILES = {
  jong: './assets/jong.png',
  fregat: './assets/fregat.png',
  perang: './assets/perang.png',
  prau: './assets/prau.png',
};

const cache = new Map();
let started = false;

export function loadShipSprites() {
  if (started) return Promise.resolve(cache.size);
  started = true;
  const jobs = Object.entries(SPRITE_FILES).map(([kind, file]) => new Promise((resolve) => {
    const img = new Image();
    img.onload = () => { cache.set(kind, img); resolve(true); };
    img.onerror = () => { resolve(false); };
    img.src = new URL(file, import.meta.url).toString();
  }));
  return Promise.all(jobs).then((results) => {
    const ok = results.filter(Boolean).length;
    if (typeof window !== 'undefined') {
      window.__spritesReady = ok === 4 ? 'ok' : (ok > 0 ? 'partial' : 'failed');
    }
    return ok;
  });
}

export function shipSprite(kind) {
  return cache.get(kind) || null;
}
