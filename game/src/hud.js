// HUD v6: DOM di atas kanvas 3D. Panel utama RINGKAS (angin, lambung,
// amunisi, skor) — muatan/kru/bekal masuk panel yang bisa dibuka/tutup.
// Layar judul/dagang/perencana/akhir adalah overlay HTML dengan tombol asli.
// Peta mini bisa diklik untuk menandai waypoint; musuh di luar layar
// ditandai label di tepi layar (proyeksi dari kamera 3D).
import { PORTS, ROUTES, SPICES, UPGRADES, CREW_NAMES, WIN_WALLET, formatNumber, windName } from './config.js';
import { cargoLoad, spicePrice } from './cargo.js';
import { currentRoute, routeTargetPort, listUpgrades } from './ports.js';
import { drawWindRose, windLabel, sailSpeedFactor } from './wind.js';
import { enemyStateLabel } from './enemy.js';
import { projectToScreen, getQuality, setQuality } from './render.js';
import { ensureAudio, toggleMute, isMuted } from './audio.js';

const $ = (id) => document.getElementById(id);
const cache = new Map();
function setText(el, v) {
  if (!el) return;
  if (cache.get(el) !== v) {
    cache.set(el, v);
    el.textContent = v;
  }
}

let worldRef = null;
let cbRef = null;
let tradeSig = '';
let edgeDivs = [];
let roseCtx = null;
let miniCtx = null;

function screenOf(world) {
  return world.screen;
}

function showScreens(world) {
  const s = screenOf(world);
  $('screen-title').style.display = s === 'title' ? 'flex' : 'none';
  $('screen-trade').style.display = s === 'trade' ? 'flex' : 'none';
  $('screen-planner').style.display = s === 'planner' ? 'flex' : 'none';
  $('screen-end').style.display = s === 'end' ? 'flex' : 'none';
  const inGame = s === 'play' || s === 'trade' || s === 'planner';
  $('windpanel').style.display = inGame ? 'block' : 'none';
  $('routepanel').style.display = inGame ? 'block' : 'none';
  $('minimap-wrap').style.display = inGame ? 'block' : 'none';
  $('cannonbar').style.display = inGame ? 'block' : 'none';
  $('cargotoggle').style.display = inGame ? 'block' : 'none';
  $('hint').style.display = inGame ? 'block' : 'none';
  if (!inGame) $('cargopanel').style.display = 'none';
}

function drawMinimap(world) {
  const ctx = miniCtx;
  if (!ctx) return;
  const W = 272;
  const H = 128;
  const mx = (x) => (x / 2600) * W;
  const my = (y) => (y / 1800) * H;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#bfe8e0';
  ctx.fillRect(0, 0, W, H);
  // Garis rute kapal -> tujuan.
  const targetPort = routeTargetPort(world);
  const target = world.waypoint || targetPort;
  if (target) {
    ctx.strokeStyle = '#d7263d';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(mx(world.ship.x), my(world.ship.y));
    ctx.lineTo(mx(target.x), my(target.y));
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // Pelabuhan.
  for (const p of PORTS) {
    ctx.fillStyle = '#5b4636';
    ctx.beginPath();
    ctx.arc(mx(p.x), my(p.y), 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3d2c1e';
    ctx.font = 'bold 9px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText(p.name, mx(p.x) + 5, my(p.y) + 3);
  }
  // Waypoint.
  if (world.waypoint) {
    ctx.strokeStyle = '#d7263d';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(mx(world.waypoint.x), my(world.waypoint.y), 6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(mx(world.waypoint.x) - 4, my(world.waypoint.y) - 4);
    ctx.lineTo(mx(world.waypoint.x) + 4, my(world.waypoint.y) + 4);
    ctx.moveTo(mx(world.waypoint.x) + 4, my(world.waypoint.y) - 4);
    ctx.lineTo(mx(world.waypoint.x) - 4, my(world.waypoint.y) + 4);
    ctx.stroke();
  }
  // Musuh.
  for (const e of world.enemies) {
    ctx.fillStyle = '#8f1a1a';
    ctx.beginPath();
    ctx.arc(mx(e.x), my(e.y), 3, 0, Math.PI * 2);
    ctx.fill();
  }
  // Kapal pemain (panah merah searah haluan).
  ctx.save();
  ctx.translate(mx(world.ship.x), my(world.ship.y));
  ctx.rotate(world.ship.heading);
  ctx.fillStyle = '#d7263d';
  ctx.beginPath();
  ctx.moveTo(7, 0);
  ctx.lineTo(-5, -4);
  ctx.lineTo(-5, 4);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function buildTrade(world) {
  const port = world.dockedPort;
  if (!port) return;
  const ship = world.ship;
  const sig = `${port.id}|${ship.wallet}|${ship.cargo.pala},${ship.cargo.cengkih},${ship.cargo.lada}|${ship.upgrades.join(',')}`;
  if (sig === tradeSig) return;
  tradeSig = sig;
  setText($('trade-port'), `PELABUHAN ${port.name.toUpperCase()} — PASAR REMPAH`);
  setText($('trade-wallet'), `Dompet: ${formatNumber(ship.wallet)} keping · Muatan: ${cargoLoad(ship.cargo)}/${ship.capacity}`);
  const tbody = $('trade-spices');
  tbody.innerHTML = '';
  for (const sp of SPICES) {
    const price = spicePrice(port.id, sp.id);
    const tr = document.createElement('tr');
    const tdName = document.createElement('td');
    tdName.textContent = sp.name;
    const tdPrice = document.createElement('td');
    tdPrice.textContent = `${price} keping`;
    const tdBuy = document.createElement('td');
    for (const qty of [10, 40]) {
      const b = document.createElement('button');
      b.className = 'btn sm';
      b.textContent = `Beli ${qty}`;
      b.disabled = ship.wallet < price * qty || cargoLoad(ship.cargo) + qty > ship.capacity;
      b.addEventListener('click', () => cbRef.onTradeAction(`buy:${sp.id}:${qty}`));
      tdBuy.appendChild(b);
      tdBuy.appendChild(document.createTextNode(' '));
    }
    const tdSell = document.createElement('td');
    for (const qty of [10, 40]) {
      const b = document.createElement('button');
      b.className = 'btn sm';
      b.textContent = `Jual ${qty}`;
      b.disabled = ship.cargo[sp.id] <= 0;
      b.addEventListener('click', () => cbRef.onTradeAction(`sell:${sp.id}:${qty}`));
      tdSell.appendChild(b);
      tdSell.appendChild(document.createTextNode(' '));
    }
    const tdOwn = document.createElement('td');
    tdOwn.textContent = String(ship.cargo[sp.id]);
    tr.append(tdName, tdPrice, tdBuy, tdSell, tdOwn);
    tbody.appendChild(tr);
  }
  const upWrap = $('trade-upgrades');
  upWrap.innerHTML = '';
  for (const up of listUpgrades()) {
    const owned = ship.upgrades.includes(up.id);
    const row = document.createElement('div');
    row.className = 'route-row';
    const info = document.createElement('div');
    info.className = 'info';
    info.innerHTML = `<b>${up.name}</b> — ${up.desc} <span class="risk">${up.cost} keping</span>`;
    const b = document.createElement('button');
    b.className = 'btn sm';
    b.textContent = owned ? 'DIMILIKI' : `BELI (${up.cost})`;
    b.disabled = owned || ship.wallet < up.cost;
    b.addEventListener('click', () => cbRef.onTradeAction(`upgrade:${up.id}`));
    row.append(info, b);
    upWrap.appendChild(row);
  }
  // Rebuild (innerHTML='') menghancurkan tombol yang sedang fokus — bila
  // fokus tertinggal di tombol yang sudah lepas dari DOM, keyboard (T/R/P/
  // Spasi/panah) berhenti bekerja karena event tidak sampai ke window.
  // Kembalikan fokus ke body supaya shortcut tetap jalan.
  if (document.activeElement && !document.activeElement.isConnected) {
    document.activeElement.blur();
  }
}

function buildPlanner(world) {
  const wrap = $('planner-routes');
  wrap.innerHTML = '';
  for (const r of ROUTES) {
    const dest = PORTS.find((p) => p.name === r.to);
    const row = document.createElement('div');
    row.className = 'route-row';
    row.dataset.route = String(r.n);
    const info = document.createElement('div');
    info.className = 'info';
    info.innerHTML = `<b>Rute ${r.n}: ${r.from} → ${r.to}</b> · ${r.par} <span class="risk">Risiko: ${r.risk}</span>`;
    const b = document.createElement('button');
    b.className = 'btn sm';
    b.textContent = 'TANDAI TUJUAN';
    b.addEventListener('click', () => cbRef.onRouteRow(dest));
    row.append(info, b);
    wrap.appendChild(row);
  }
}

export function initHUD(world, cb) {
  worldRef = world;
  cbRef = cb;
  roseCtx = $('rosecv').getContext('2d');
  miniCtx = $('minimap').getContext('2d');
  const edgeWrap = $('edge-labels');
  for (let i = 0; i < 3; i += 1) {
    const d = document.createElement('div');
    d.className = 'edge-label';
    edgeWrap.appendChild(d);
    edgeDivs.push(d);
  }
  $('btn-start').addEventListener('click', () => cb.onStart());
  $('btn-continue').addEventListener('click', () => cb.onContinue());
  $('btn-trade-close').addEventListener('click', () => cb.onCloseTrade());
  $('btn-planner-close').addEventListener('click', () => cb.onClosePlanner());
  $('btn-restart').addEventListener('click', () => cb.onRestart());
  $('cargotoggle').addEventListener('click', () => {
    const p = $('cargopanel');
    const open = p.style.display === 'block';
    p.style.display = open ? 'none' : 'block';
    $('cargotoggle').textContent = open ? 'MUATAN ▸' : 'MUATAN ▾';
  });
  $('minimap').addEventListener('click', (ev) => {
    const rect = $('minimap').getBoundingClientRect();
    const px = ev.clientX - rect.left;
    const py = ev.clientY - rect.top;
    cb.onMinimapClick((px / 272) * 2600, (py / 128) * 1800);
  });
  // v7.3: tombol suara (WebAudio, dibuat saat klik pertama) + kualitas.
  $('mutebtn').addEventListener('click', () => {
    ensureAudio();
    const m = toggleMute();
    $('mutebtn').textContent = m ? 'SUARA: OFF' : 'SUARA: ON';
  });
  $('qualitybtn').addEventListener('click', () => {
    const q = getQuality() === 'tinggi' ? 'rendah' : 'tinggi';
    setQuality(q);
    $('qualitybtn').textContent = q === 'tinggi' ? 'KUALITAS: TINGGI' : 'KUALITAS: RENDAH';
  });
  // Panel tutorial bisa ditutup (×) dan dibuka lagi via pil PANDUAN di
  // tempat yang sama — tanpa menghentikan langkah tutorialnya.
  $('tut-close').addEventListener('click', () => cb.onHideTutorial());
  $('tutpill').addEventListener('click', () => cb.onShowTutorial());
  buildPlanner(world);
}

export function updateHUD(world, opts = {}) {
  const ship = world.ship;
  showScreens(world);
  const s = screenOf(world);
  // Bilah atas: hanya skor / dompet / rute (ringkas) + bar progres tujuan.
  const route = currentRoute(world);
  setText($('topstats'), `SKOR ${formatNumber(ship.score)} · DOMPET ${formatNumber(ship.wallet)} · RUTE ${route ? route.n : '—'}/5`);
  // v7: progres menuju 10.000 emas (tujuan menang) — bar emas di bilah atas.
  const goalPct = Math.min(100, Math.round((ship.wallet / WIN_WALLET) * 100));
  setText($('goaltext'), `TUJUAN 10.000 — ${formatNumber(ship.wallet)} (${goalPct}%)`);
  $('goalfill').style.width = `${goalPct}%`;
  // Panel angin: mawar + arah/kekuatan + ramalan BERIKUTNYA dalam SATU pill
  // (v7: ramalan digabung ke baris yang sama, bukan baris terpisah).
  if (roseCtx && (s === 'play' || s === 'trade' || s === 'planner')) {
    roseCtx.clearRect(0, 0, 76, 76);
    drawWindRose(roseCtx, world.wind, 38, 38, 32);
  }
  const nextWind = world.wind.next ? `${world.wind.next.speedKn} kn · ${windName(world.wind.next.index)}` : '—';
  setText($('windtext'), `${windLabel(world.wind)}\nBERIKUTNYA ${nextWind}\nLayar ${Math.round(ship.sailTrim * 100)}%\nDorong angin ${Math.round(sailSpeedFactor(ship.heading, world.wind) * 100)}%`);
  // Panel rute.
  if (route) {
    const dest = routeTargetPort(world);
    const dist = dest ? Math.round(Math.hypot(dest.x - ship.x, dest.y - ship.y)) : 0;
    setText($('routetext'), `Rute ${route.n}: ${route.from} → ${route.to}\nJarak ${formatNumber(dist)} m · Par ${route.par}`);
    setText($('routescore'), `Rute selesai: ${ship.routesDone} · Laba dagang: ${formatNumber(world.stats.profit)} keping`);
  }
  // Peta mini.
  if (s === 'play' || s === 'trade' || s === 'planner') drawMinimap(world);
  // Meriam + lambung. (Timer reload ada di world.cannons; ship.cannons = jumlah meriam.)
  setText($('cannontext'), `MERIAM ${ship.cannons}/${ship.cannons} · AMUNISI ${Math.floor(ship.ammo)}/${ship.ammoMax}`);
  $('reload-right').style.width = `${Math.round((1 - Math.max(0, world.cannons.right) / 3) * 100)}%`;
  $('reload-left').style.width = `${Math.round((1 - Math.max(0, world.cannons.left) / 3) * 100)}%`;
  setText($('hulltext'), `${Math.round(ship.hull)}/${ship.maxHull}`);
  $('hullbar').style.width = `${Math.round((ship.hull / ship.maxHull) * 100)}%`;
  // Panel muatan (detail, default tertutup).
  const load = cargoLoad(ship.cargo);
  setText($('cargotext'), `Pala ${ship.cargo.pala} · Cengkih ${ship.cargo.cengkih} · Lada ${ship.cargo.lada}\nMuatan ${load}/${ship.capacity} · Bekal ${ship.provisions} hari`);
  setText($('crewtext'), `Kru ${ship.crew}/${ship.maxCrew}: ${CREW_NAMES.slice(0, Math.min(6, ship.crew)).join(', ')}${ship.crew > 6 ? '…' : ''}`);
  // Pesan.
  const msg = $('message');
  if (world.message && world.messageTimer > 0) {
    msg.style.display = 'block';
    setText(msg, world.message);
  } else {
    msg.style.display = 'none';
  }
  // Tutorial 3 langkah (bisa disembunyikan sementara via ×; dibuka lagi via pil PANDUAN).
  const tut = $('tutorial');
  $('tutpill').style.display = (world.tutorial && !world.tutorial.done && world.tutorial.hidden && s === 'play') ? 'inline-block' : 'none';
  if (world.tutorial && !world.tutorial.done && !world.tutorial.hidden && s === 'play') {
    tut.style.display = 'block';
    const step = world.tutorial.step;
    const mark = (i, text) => {
      const el = $(`tut-step${i}`);
      const done = step > i;
      const cur = step === i;
      el.className = `step${done ? ' done' : ''}`;
      setText(el, `${done ? '✓' : cur ? '▶' : '○'} ${text}`);
    };
    mark(0, 'Beli muatan di pelabuhan (tekan T saat bersandar) — tujuan: kumpulkan 10.000 emas!');
    mark(1, 'Berlayar ke pelabuhan tujuan (ikuti garis merah)');
    mark(2, 'Jual muatan di pasar tujuan (tekan T)');
  } else {
    tut.style.display = 'none';
  }
  // Layar dagang: bangun ulang bila state berubah.
  if (s === 'trade') buildTrade(world);
  else tradeSig = '';
  // Perencana: tandai rute aktif.
  if (s === 'planner') {
    for (const row of document.querySelectorAll('#planner-routes .route-row')) {
      row.classList.toggle('current', route && Number(row.dataset.route) === route.n);
    }
  }
  // Layar akhir.
  if (s === 'end') {
    setText($('end-title'), world.victory ? 'ARMADA JAYA!' : 'KAPAL KARAM');
    setText($('end-stats'), `${world.victory ? 'Kamu mencapai 10.000 emas! ' : ''}Skor ${formatNumber(ship.score)} · Dompet ${formatNumber(ship.wallet)} keping · Rute selesai ${ship.routesDone}/5 · Laba dagang ${formatNumber(world.stats.profit)} keping · Musuh ditenggelamkan ${world.stats.sunk} · Tembakan ${world.stats.shotsFired} (kena ${world.stats.hits})`);
  }
  // Tombol LANJUTKAN hanya bila ada save.
  $('btn-continue').style.display = cbRef.hasSave() ? 'inline-block' : 'none';
  // Label tepi untuk musuh di luar layar.
  let shown = 0;
  for (const e of world.enemies) {
    if (shown >= 3) break;
    const p = projectToScreen(e.x, e.y);
    const div = edgeDivs[shown];
    if (!p.visible && !p.behind) {
      const st = enemyStateLabel(e.state);
      div.style.display = 'block';
      setText(div, `${e.name.toUpperCase()}${st ? ` · ${st}` : ''} · ${formatNumber(Math.round(Math.hypot(e.x - ship.x, e.y - ship.y)))} m`);
      // Jepit pakai lebar pill yang terukur — nama panjang + jarak bisa
      // ~350px; jepit titik tengah saja (60..1220) membuat pill terpotong
      // di tepi kanan/kiri layar.
      const w = div.offsetWidth || 200;
      const cx = Math.max(w / 2 + 8, Math.min(1280 - w / 2 - 8, p.x));
      let cy = Math.max(90, Math.min(740, p.y));
      // v7.3: jangan menutupi panel MERIAM (kanan-bawah, x>924, atas ~y 654):
      // label tepi yang jatuh di zona itu didorong ke atas panel.
      if (cx + w / 2 > 920 && cy + 14 > 648) cy = 648 - 14 - 4;
      div.style.left = `${cx}px`;
      div.style.top = `${cy}px`;
      shown += 1;
    }
  }
  for (let i = shown; i < edgeDivs.length; i += 1) edgeDivs[i].style.display = 'none';
}
