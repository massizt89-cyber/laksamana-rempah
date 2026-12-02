// Wind Rose: arah dan kekuatan angin yang berubah tiap 2-3 menit, dengan
// ramalan arah berikutnya. Kecepatan kapal = fungsi sudut layar terhadap
// angin: laju penuh saat angin dari belakang, merayap saat melawan angin.
// Ini mekanik inti pelayaran.
import { windName } from './config.js';
import { angleDifference, clamp, randomRange } from './random.js';

// Arah disimpan sebagai indeks mata angin 0..7; `from` = radian arah angin bertiup DARI.
export function createWind(rng) {
  const index = Math.floor(rng() * 8);
  const speedKn = 12 + Math.floor(rng() * 6);
  const wind = {
    index,
    from: (index * Math.PI) / 4 - Math.PI / 2,
    speedKn,
    timer: 0,
    nextChange: randomRange(rng, 120, 180),
    next: null,
  };
  wind.next = planNextWind(wind, rng);
  return wind;
}

// Rencana perubahan angin berikutnya (ramalan): arah bergeser 1-2 langkah,
// kekuatan berubah ±4 kn. Dihitung lebih dulu supaya panel angin bisa
// menampilkan ramalan.
export function planNextWind(wind, rng) {
  const step = rng() < 0.6 ? 1 : 2;
  const dir = rng() < 0.5 ? step : -step;
  const nextIndex = (wind.index + dir + 8) % 8;
  return { index: nextIndex, speedKn: clamp(wind.speedKn + Math.floor(randomRange(rng, -4, 5)), 6, 22) };
}

// Maju jam angin; bila waktunya tiba, terapkan ramalan lalu rencanakan yang baru.
export function updateWindRose(wind, rng, dt) {
  wind.timer += dt;
  if (wind.timer < wind.nextChange) return false;
  wind.timer = 0;
  wind.nextChange = randomRange(rng, 120, 180);
  const next = wind.next || planNextWind(wind, rng);
  wind.index = next.index;
  wind.from = (wind.index * Math.PI) / 4 - Math.PI / 2;
  wind.speedKn = next.speedKn;
  wind.next = planNextWind(wind, rng);
  return true;
}

// Faktor laju layar 0,25 (melawan angin) sampai 1,0 (angin dari belakang).
export function sailSpeedFactor(heading, wind) {
  const windTo = wind.from + Math.PI;
  const diff = angleDifference(heading, windTo);
  return 0.25 + 0.75 * (0.5 + 0.5 * Math.cos(diff));
}

export function windLabel(wind) {
  return `ANGIN ${wind.speedKn} kn · ${windName(wind.index)}`;
}

// Gambar mawar angin: lingkaran kompas + panah arah + label. Dipakai HUD dan panel pelayaran.
export function drawWindRose(ctx, wind, cx, cy, radius) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = '#f7ead0';
  ctx.strokeStyle = '#5b4636';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#5b4636';
  ctx.font = `bold ${Math.max(11, radius * 0.22)}px Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const labels = ['U', 'TL', 'T', 'TG', 'S', 'BD', 'B', 'BL'];
  for (let i = 0; i < 8; i += 1) {
    const a = (i * Math.PI) / 4 - Math.PI / 2;
    ctx.fillText(labels[i], Math.cos(a) * radius * 0.78, Math.sin(a) * radius * 0.78);
  }
  // Panah menunjuk ke arah angin bertiup (ke arah `from` + PI).
  const to = wind.from + Math.PI;
  ctx.rotate(to + Math.PI / 2);
  ctx.fillStyle = '#b3402a';
  ctx.beginPath();
  ctx.moveTo(0, -radius * 0.62);
  ctx.lineTo(radius * 0.22, radius * 0.3);
  ctx.lineTo(0, radius * 0.12);
  ctx.lineTo(-radius * 0.22, radius * 0.3);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}
