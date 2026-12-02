// Audio WebAudio sederhana (v7.3): meriam, koin, ombak.
// Dibuat MALAS (lazy) pada interaksi pertama pemain — kebijakan autoplay
// browser melarang AudioContext berbunyi sebelum gesture. Semua pemanggilan
// aman bila audio tidak tersedia (headless / ditolak): try/catch + flag,
// jadi pageErrors tetap kosong.
let ctx = null;
let muted = false;
let available = false;
let waveGain = null;

export function isAudioAvailable() { return available; }
export function isMuted() { return muted; }

export function toggleMute() {
  muted = !muted;
  if (waveGain) waveGain.gain.value = muted ? 0 : 0.05;
  return muted;
}

// Buat/resume AudioContext. Idempotent — aman dipanggil tiap interaksi.
export function ensureAudio() {
  try {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      startWaves();
    }
    available = ctx.state === 'running';
    if (ctx.state === 'suspended') {
      Promise.resolve(ctx.resume()).then(() => {
        available = ctx.state === 'running';
      }).catch(() => { available = false; });
    }
  } catch {
    available = false;
  }
  return available;
}

// Ombak: loop noise cokelat lewat lowpass + LFO pelan (naik-turun).
function startWaves() {
  if (!ctx || waveGain) return;
  try {
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i += 1) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.02 * w) / 1.02;
      data[i] = last * 3;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = 420;
    const gain = ctx.createGain();
    gain.gain.value = muted ? 0 : 0.05;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.08;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.025;
    lfo.connect(lfoGain);
    lfoGain.connect(gain.gain);
    src.connect(filt);
    filt.connect(gain);
    gain.connect(ctx.destination);
    src.start();
    lfo.start();
    waveGain = gain;
  } catch {
    // Ombak opsional — game tetap jalan tanpa suara latar.
  }
}

// Dentum meriam: sinus turun 110 -> 38 Hz + desis noise lewat lowpass.
export function playCannon() {
  if (!ctx || muted || !available) return;
  try {
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(110, t);
    osc.frequency.exponentialRampToValueAtTime(38, t + 0.25);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.5, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    osc.connect(og);
    og.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.32);
    const len = Math.floor(ctx.sampleRate * 0.18);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 900;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.35, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    src.connect(f);
    f.connect(g);
    g.connect(ctx.destination);
    src.start(t);
  } catch {
    // Bunyi opsional — jangan pernah melempar ke game.
  }
}

// Koin dagang/rampasan: dua blip sinus 880 -> 1318 Hz.
export function playCoin() {
  if (!ctx || muted || !available) return;
  try {
    const t = ctx.currentTime;
    [880, 1318].forEach((freq, i) => {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = freq;
      const g = ctx.createGain();
      const start = t + i * 0.09;
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(0.18, start + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.22);
      o.connect(g);
      g.connect(ctx.destination);
      o.start(start);
      o.stop(start + 0.25);
    });
  } catch {
    // Bunyi opsional.
  }
}
