// Laksamana Rempah — Armada Nusantara: semua data bernama game ini.
// Satu-satunya sumber kebenaran untuk pelabuhan, rempah, musuh, upgrade, dan kru.
export const WORLD_WIDTH = 2600;
export const WORLD_HEIGHT = 1800;
export const VIEW_WIDTH = 1280;
export const VIEW_HEIGHT = 800;
export const STEP = 1 / 60;

// Tujuan menang: kumpulkan 10.000 emas (dompet) dari dagang + rampasan.
// Capai itu sebelum kapal karam — layar "ARMADA JAYA!" muncul, game selesai.
export const WIN_WALLET = 10000;

export const PORTS = [
  { id: 'banda', name: 'Banda', x: 2250, y: 900, note: 'Pulau Pala' },
  { id: 'ternate', name: 'Ternate', x: 2050, y: 300, note: 'Pulau Cengkih' },
  { id: 'malaka', name: 'Malaka', x: 350, y: 500, note: 'Selat Dagang' },
  { id: 'batavia', name: 'Batavia', x: 500, y: 1450, note: 'Kota Pelabuhan' },
  { id: 'makassar', name: 'Makassar', x: 1400, y: 1500, note: 'Gerbang Timur' },
];

// Harga beli per satuan (keping) di tiap pelabuhan. Beli murah di asal, jual mahal di jauh.
export const SPICES = [
  { id: 'pala', name: 'Pala Banda', base: 40 },
  { id: 'cengkih', name: 'Cengkih Ternate', base: 30 },
  { id: 'lada', name: 'Lada Jambi', base: 18 },
];
export const PRICES = {
  banda: { pala: 24, cengkih: 39, lada: 20 },
  ternate: { pala: 56, cengkih: 18, lada: 18 },
  malaka: { pala: 60, cengkih: 36, lada: 16 },
  batavia: { pala: 52, cengkih: 33, lada: 13 },
  makassar: { pala: 44, cengkih: 30, lada: 25 },
};

export const ROUTES = [
  { n: 1, from: 'Banda', to: 'Ternate', par: '4 mnt', risk: 'Karang' },
  { n: 2, from: 'Ternate', to: 'Makassar', par: '5 mnt', risk: 'Badai' },
  { n: 3, from: 'Banda', to: 'Malaka', par: '6 mnt', risk: 'Patroli Belanda' },
  { n: 4, from: 'Malaka', to: 'Batavia', par: '5 mnt', risk: 'Karang' },
  { n: 5, from: 'Batavia', to: 'Banda', par: '7 mnt', risk: 'Badai + Patroli' },
];

export const UPGRADES = [
  { id: 'layar', name: 'Layar Sutra', cost: 800, desc: '+15% kecepatan layar' },
  { id: 'meriam', name: 'Meriam Perunggu', cost: 1200, desc: '+25% daya tembak' },
  { id: 'lambung', name: 'Lambung Jati', cost: 1000, desc: '+50 daya tahan lambung' },
  { id: 'kru', name: 'Kru Tambahan', cost: 600, desc: '+6 kru maksimal' },
  { id: 'bekal', name: 'Bekal Kering', cost: 400, desc: '+6 hari perbekalan' },
  { id: 'kompas', name: 'Kompas Bintang', cost: 500, desc: 'Lihat risiko tiap rute' },
  { id: 'putar', name: 'Meriam Putar', cost: 1500, desc: 'Isi ulang 30% lebih cepat' },
  { id: 'lunas', name: 'Lunas Ganda', cost: 900, desc: 'Goyangan kapal -50%' },
];

export const ENEMY_CLASSES = {
  // aggro = jarak deteksi (musuh mengejar bila pemain bawa muatan/emas);
  // fleeAt = musuh melarikan diri bila HP di bawah fraksi ini.
  prau: { name: 'Perahu Dagang', hp: 40, speed: 55, cannons: 2, damage: 4, score: 80, cargo: 200, range: 230, aggro: 320, fleeAt: 0.40 },
  fregat: { name: 'Fregat Belanda', hp: 90, speed: 95, cannons: 8, damage: 7, score: 200, cargo: 60, range: 260, aggro: 480, fleeAt: 0.25 },
  perang: { name: 'Kapal Perang Portugis', hp: 180, speed: 60, cannons: 12, damage: 10, score: 400, cargo: 40, range: 280, aggro: 620, fleeAt: 0.15 },
};

export const CREW_NAMES = [
  'Nahoda Maro', 'Juru Mudi Sari', 'Juru Meriam Bima', 'Juru Layar Dewi',
  'Tukang Kayu Agus', 'Juru Masak Rina', 'Pengintai Joko', 'Juru Peta Sinta',
  'Pendayung Budi', 'Tabib Lestari', 'Juru Tali Eko', 'Penyanyi Maya',
  'Juru Api Rizal', 'Penjaga Malam Putri', 'Juru Jangkar Andi', 'Tukang Besi Nia',
  'Juru Kompas Fajar', 'Perawat Ratna', 'Juru Dayung Dedi', 'Juru Bekal Ayu',
  'Pengamat Langit Slamet', 'Juru Bendera Wulan', 'Tukang Layar Hadi', 'Juru Air Tono',
  'Penjaga Gudang Sari', 'Juru Meriam Kedua Bayu', 'Pendayung Muda Gilang', 'Juru Peta Muda Kirana',
  'Tukang Kayu Muda Bagas', 'Pengintai Muda Laras',
];

export const WIND_NAMES = [
  'UTARA', 'TIMUR LAUT', 'TIMUR', 'TENGGARA',
  'SELATAN', 'BARAT DAYA', 'BARAT', 'BARAT LAUT',
];

// Arah angin: indeks 0..7, tiap langkah 45 derajat. 0 = dari utara (meniup ke selatan).
export function windName(index) {
  return WIND_NAMES[((index % 8) + 8) % 8];
}

export function formatNumber(n) {
  return Math.floor(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}
