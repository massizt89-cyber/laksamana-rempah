// Render 3D (v6): Three.js sungguhan — laut beranimasi, kapal 3D dari
// geometri, pulau 3D, kamera miring mengikuti kapal. Logika game TIDAK
// berubah; modul ini hanya menggambar state (world) ke WebGL.
// Peta koordinat: dunia 2D (x, y) -> 3D (x, 0, y); haluan kapal +X lokal,
// group.rotation.y = -heading. Kamera di belakang-atas kapal, menatap ke
// depan haluan, jadi laut di depan kapal terlihat dengan kedalaman.
import * as THREE from './vendor/three.module.min.js';
import { PORTS, WORLD_WIDTH, WORLD_HEIGHT, VIEW_WIDTH, VIEW_HEIGHT } from './config.js';
import { CANNON_ARC, CANNON_RANGE } from './cannon.js';
import { routeTargetPort } from './ports.js';
import { enemyStateLabel } from './enemy.js';

const SEA_DEEP = new THREE.Color(0x1a9a8a);
const SEA_SHALLOW = new THREE.Color(0xa5ead9);
const FOG_COLOR = 0xa8e0d4;

let renderer = null;
let scene = null;
let camera = null;
let waterMesh = null;
let waterPos = null;
let waterBase = null;
let time = 0;
let cameraSnapped = false;
let playerShip = null;
let enemyShips = new Map();
let arcRight = null;
let arcLeft = null;
let arcLabelRight = null;
let arcLabelLeft = null;
let ballPool = [];
let smokePool = [];
let splashPool = [];
let stormGroups = [];
let reefMeshes = [];
let whirlGroup = null;
let guideLine = null;
let guideRing = null;
let guideLabel = null;
let playerLabel = null;
let enemyLabels = new Map();
let portLabels = [];
let wakeMesh = null;
let foamMesh = null;
let tmpVec = null;
let gameCanvas = null;
let hudPanelRects = [];
// v7.3: kualitas render (tinggi/rendah) + bayangan garis air per kapal
// (disembunyikan di kualitas rendah) + pool angka damage melayang.
let quality = 'tinggi';
let shadowMeshes = [];
let dmgPool = [];
// v7.3b: label badai + pusaran (disembunyikan dengan aturan yang sama
// seperti label pelabuhan bila terpotong tepi / tertutup panel HUD).
let stormLabels = [];
let whirlLabelSprite = null;

// Dimensi kapal 3D per kelas (panjang x lebar, dalam satuan dunia).
// Player 'jong' sedikit lebih besar + bendera merah supaya mudah dikenali.
const SHIP_DIMS = {
  jong: { len: 42, beam: 15, masts: [-11, 12], sailW: 22, sailH: 24, hull: 0x7a4a21, sail: 0xf5eeda, flag: 0xd7263d, scale: 1.15 },
  prau: { len: 34, beam: 12, masts: [-8, 8], sailW: 18, sailH: 20, hull: 0x8a5a2a, sail: 0xe8dcc0, flag: 0x2a6f4f, scale: 1 },
  fregat: { len: 48, beam: 16, masts: [-15, 0, 15], sailW: 24, sailH: 26, hull: 0x3a3f4a, sail: 0xf2ead8, flag: 0x1a4d8f, scale: 1 },
  perang: { len: 54, beam: 18, masts: [-17, 0, 17], sailW: 26, sailH: 28, hull: 0x4a2a1a, sail: 0xefe6cc, flag: 0x8f1a1a, scale: 1 },
};

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// Label mengambang (sprite) di atas objek dunia: pil perkamen + teks gelap.
// depthTest false supaya label selalu terbaca di screenshot (anotasi, bukan
// bagian dunia). setText hanya menggambar ulang bila teks berubah.
class LabelSprite {
  constructor(scaleW = 110, scaleH = 26, fontPx = 22) {
    this.canvas = makeCanvas(512, 128);
    this.ctx = this.canvas.getContext('2d');
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.anisotropy = 4;
    this.sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.texture, transparent: true, depthTest: false, depthWrite: false }));
    this.sprite.scale.set(scaleW, scaleH, 1);
    this.sprite.renderOrder = 10;
    this.fontPx = fontPx;
    this.lastText = null;
    this.lastFill = null;
    this.lastTextColor = null;
  }
  setText(text, fill = '#f7ead0', textColor = '#3d2c1e') {
    if (text === this.lastText && fill === this.lastFill && textColor === this.lastTextColor) return;
    this.lastText = text;
    this.lastFill = fill;
    this.lastTextColor = textColor;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, 512, 128);
    let fontPx = this.fontPx;
    let tw;
    for (const candidate of [30, 28, 26, 24, 22, 20].filter((size) => size <= this.fontPx)) {
      fontPx = candidate;
      ctx.font = `bold ${fontPx}px Georgia, serif`;
      tw = ctx.measureText(text).width;
      if (tw + 52 <= 500 || fontPx === 20) break;
    }
    const pad = 26;
    const w = Math.min(500, tw + pad * 2);
    const h = 62;
    const x = (512 - w) / 2;
    const y = (128 - h) / 2;
    ctx.fillStyle = fill;
    ctx.strokeStyle = '#3d2c1e';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 16);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = textColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 256, y + h / 2 + 2, w - pad * 2);
    this.texture.needsUpdate = true;
  }
}

function pillTexture(drawFn, w, h) {
  const c = makeCanvas(w, h);
  drawFn(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  return t;
}

// Tekstur asap (lingkaran radial putih-abu) + tekstur wake (gradasi putih).
function smokeTexture() {
  return pillTexture((ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(240,240,235,0.85)');
    g.addColorStop(0.6, 'rgba(200,200,190,0.45)');
    g.addColorStop(1, 'rgba(200,200,190,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }, 128, 128);
}

function wakeTexture() {
  return pillTexture((ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, 'rgba(255,255,255,0.55)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }, 256, 64);
}

export function initRenderer(canvas, world) {
  gameCanvas = canvas;
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setSize(VIEW_WIDTH, VIEW_HEIGHT, false);
  // v7.3: batasi pixel ratio maks 1,5 (layar hidpi tidak lagi merender 2x).
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9adcd2);
  scene.fog = new THREE.Fog(FOG_COLOR, 800, 2200);
  camera = new THREE.PerspectiveCamera(60, VIEW_WIDTH / VIEW_HEIGHT, 1, 5000);
  tmpVec = new THREE.Vector3();

  scene.add(new THREE.HemisphereLight(0xbfe8ff, 0x2a6f66, 1.25));
  const sun = new THREE.DirectionalLight(0xfff2d0, 1.35);
  sun.position.set(400, 700, 250);
  scene.add(sun);

  // Laut luar (di luar batas dunia) supaya kamera tidak melihat kehampaan.
  const outer = new THREE.Mesh(
    new THREE.PlaneGeometry(9000, 9000),
    new THREE.MeshPhongMaterial({ color: 0x149a8a, shininess: 60, specular: 0x66cccc })
  );
  outer.rotation.x = -Math.PI / 2;
  outer.position.set(WORLD_WIDTH / 2, -2, WORLD_HEIGHT / 2);
  scene.add(outer);

  // Laut utama: bidang 96x64 segmen, warna vertex dangkal di dekat pelabuhan.
  const geo = new THREE.PlaneGeometry(WORLD_WIDTH, WORLD_HEIGHT, 96, 64);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const tmpColor = new THREE.Color();
  for (let i = 0; i < pos.count; i += 1) {
    const wx = pos.getX(i) + WORLD_WIDTH / 2;
    const wz = pos.getZ(i) + WORLD_HEIGHT / 2;
    let dmin = Infinity;
    for (const p of PORTS) {
      const d = Math.hypot(wx - p.x, wz - p.y);
      if (d < dmin) dmin = d;
    }
    const t = Math.max(0, Math.min(1, (dmin - 70) / 280));
    tmpColor.copy(SEA_SHALLOW).lerp(SEA_DEEP, t);
    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  waterMesh = new THREE.Mesh(geo, new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 90, specular: 0x99ffff }));
  waterMesh.position.set(WORLD_WIDTH / 2, 0, WORLD_HEIGHT / 2);
  scene.add(waterMesh);
  waterPos = geo.attributes.position;
  waterBase = new Float32Array(waterPos.array);

  // Pulau 3D per pelabuhan: pasir + rumput + puncak batu + palem + dermaga.
  const sandMat = new THREE.MeshPhongMaterial({ color: 0xd9c08a, shininess: 5 });
  const grassMat = new THREE.MeshPhongMaterial({ color: 0x4d9e4d, shininess: 5 });
  const rockMat = new THREE.MeshPhongMaterial({ color: 0x8a7a68, shininess: 5, flatShading: true });
  const trunkMat = new THREE.MeshPhongMaterial({ color: 0x6b4a2a, shininess: 5 });
  const leafMat = new THREE.MeshPhongMaterial({ color: 0x2f7d32, shininess: 5 });
  const woodMat = new THREE.MeshPhongMaterial({ color: 0x8a6a3a, shininess: 10 });
  for (const p of PORTS) {
    const g = new THREE.Group();
    g.position.set(p.x, 0, p.y);
    const sand = new THREE.Mesh(new THREE.CylinderGeometry(52, 80, 10, 20), sandMat);
    sand.position.y = 5;
    g.add(sand);
    const grass = new THREE.Mesh(new THREE.CylinderGeometry(44, 54, 9, 20), grassMat);
    grass.position.y = 13;
    g.add(grass);
    const peak = new THREE.Mesh(new THREE.ConeGeometry(20, 20, 12), rockMat);
    peak.position.y = 26;
    g.add(peak);
    for (let i = 0; i < 3; i += 1) {
      const a = (i / 3) * Math.PI * 2 + 0.6;
      const px = Math.cos(a) * 30;
      const pz = Math.sin(a) * 30;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.4, 20, 6), trunkMat);
      trunk.position.set(px, 26, pz);
      trunk.rotation.z = 0.12 * (i % 2 === 0 ? 1 : -1);
      g.add(trunk);
      const leaves = new THREE.Mesh(new THREE.SphereGeometry(8, 10, 8), leafMat);
      leaves.scale.set(1, 0.55, 1);
      leaves.position.set(px + 2, 37, pz);
      g.add(leaves);
    }
    const dock = new THREE.Mesh(new THREE.BoxGeometry(48, 3, 10), woodMat);
    dock.position.set(72, 2, 0);
    g.add(dock);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 26, 6), trunkMat);
    pole.position.set(0, 30, 0);
    g.add(pole);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(12, 7), new THREE.MeshPhongMaterial({ color: 0xd7263d, side: THREE.DoubleSide }));
    flag.position.set(6.5, 40, 0);
    g.add(flag);
    scene.add(g);
    const label = new LabelSprite(150, 30, 20);
    label.setText(`${p.name.toUpperCase()} · ${p.note}`);
    label.sprite.position.set(p.x, 62, p.y);
    scene.add(label.sprite);
    portLabels.push(label);
  }

  // --- Kapal 3D: lambung extrude + geladak + tiang + layar menggembung + bendera.
  playerShip = buildShip('jong');
  scene.add(playerShip.group);
  wakeMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(70, 18),
    new THREE.MeshBasicMaterial({ map: wakeTexture(), transparent: true, opacity: 0, depthWrite: false })
  );
  wakeMesh.rotation.x = -Math.PI / 2;
  wakeMesh.position.set(-52, 2, 0);
  playerShip.group.add(wakeMesh);
  foamMesh = new THREE.Mesh(
    new THREE.CircleGeometry(9, 16),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false })
  );
  foamMesh.rotation.x = -Math.PI / 2;
  foamMesh.scale.set(1.4, 0.8, 1);
  foamMesh.position.set(22, 2, 0);
  playerShip.group.add(foamMesh);
  playerLabel = new LabelSprite(130, 24, 20);
  playerLabel.setText('JONG · LAKSAMANA REMPAH');
  playerLabel.sprite.position.set(0, 74, 0);
  playerShip.group.add(playerLabel.sprite);

  // Busur meriam 3D: sektor cincin di atas air, mengikuti kapal.
  // Kanan = heading + PI/2 = +Z lokal; CANNON_ARC adalah setengah lebar.
  const arcGeoR = new THREE.RingGeometry(14, CANNON_RANGE, 32, 1, -Math.PI / 2 - CANNON_ARC, 2 * CANNON_ARC);
  arcGeoR.rotateX(-Math.PI / 2);
  const arcGeoL = new THREE.RingGeometry(14, CANNON_RANGE, 32, 1, Math.PI / 2 - CANNON_ARC, 2 * CANNON_ARC);
  arcGeoL.rotateX(-Math.PI / 2);
  arcRight = new THREE.Mesh(arcGeoR, new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false }));
  arcRight.position.y = 4;
  playerShip.group.add(arcRight);
  arcLeft = new THREE.Mesh(arcGeoL, new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false }));
  arcLeft.position.y = 4;
  playerShip.group.add(arcLeft);
  // Busur menunjukkan jarak dunia, bukan skala visual lambung pemain.
  arcRight.scale.setScalar(1 / playerShip.group.scale.x);
  arcLeft.scale.copy(arcRight.scale);
  arcLabelRight = new LabelSprite(120, 26, 20);
  arcLabelRight.sprite.position.set(0, 16, 0.45 * CANNON_RANGE);
  playerShip.group.add(arcLabelRight.sprite);
  arcLabelLeft = new LabelSprite(120, 26, 20);
  arcLabelLeft.sprite.position.set(0, 16, -0.45 * CANNON_RANGE);
  playerShip.group.add(arcLabelLeft.sprite);

  // Pool bola meriam / asap / cipratan (dipakai ulang, disinkron dari world).
  const ballGeo = new THREE.SphereGeometry(3, 10, 8);
  const ballMat = new THREE.MeshPhongMaterial({ color: 0x1a1a1a, shininess: 20 });
  for (let i = 0; i < 24; i += 1) {
    const m = new THREE.Mesh(ballGeo, ballMat);
    m.visible = false;
    scene.add(m);
    ballPool.push(m);
  }
  const smokeTex = smokeTexture();
  for (let i = 0; i < 16; i += 1) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, opacity: 0, depthWrite: false }));
    s.visible = false;
    scene.add(s);
    smokePool.push(s);
  }
  const splashGeo = new THREE.RingGeometry(5, 9, 20);
  splashGeo.rotateX(-Math.PI / 2);
  for (let i = 0; i < 8; i += 1) {
    const m = new THREE.Mesh(splashGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
    m.visible = false;
    scene.add(m);
    splashPool.push(m);
  }

  // Samakan kapasitas dengan batas 12 angka di enemy.js / world.js.
  // Skala + font seperti label musuh supaya angka terbaca (skala 90x22
  // awal: pill 48px menyatu dengan layar krem — tidak terbaca).
  for (let i = 0; i < 12; i += 1) {
    const label = new LabelSprite(150, 34, 30);
    label.sprite.material.fog = false;
    label.sprite.renderOrder = 20;
    label.sprite.visible = false;
    label.sprite.frustumCulled = false;
    scene.add(label.sprite);
    dmgPool.push(label);
  }

  // Hazard: karang (kerucut batu + label), pusaran (cakram gelap + cincin
  // berputar + label), badai (gugus bola gelap + label). Posisi awal dari
  // world.hazards; badai bergerak — sinkron tiap frame di renderWorld.
  const reefRockMat = new THREE.MeshPhongMaterial({ color: 0x6e6258, shininess: 5, flatShading: true });
  for (const r of (world?.hazards?.reefs ?? [])) {
    const rock = new THREE.Mesh(new THREE.ConeGeometry(r.r * 0.55, 18, 9), reefRockMat);
    rock.position.set(r.x, 7, r.y);
    scene.add(rock);
    const label = new LabelSprite(70, 20, 20);
    label.setText('KARANG');
    label.sprite.position.set(r.x, 26, r.y);
    scene.add(label.sprite);
    reefMeshes.push(rock);
  }
  const whirl = world?.hazards?.whirlpool;
  if (whirl) {
    whirlGroup = new THREE.Group();
    whirlGroup.position.set(whirl.x, 0, whirl.y);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(whirl.r, 32), new THREE.MeshBasicMaterial({ color: 0x143c5a, transparent: true, opacity: 0.5, depthWrite: false }));
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = 1.5;
    whirlGroup.add(disc);
    for (let i = 0; i < 2; i += 1) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(whirl.r * (0.45 + i * 0.25), whirl.r * (0.5 + i * 0.25), 32), new THREE.MeshBasicMaterial({ color: 0x9fd8d0, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 2;
      ring.userData.spin = i === 0 ? 0.5 : -0.35;
      whirlGroup.add(ring);
    }
    const label = new LabelSprite(80, 22, 20);
    label.setText('PUSARAN');
    label.sprite.position.set(0, 30, 0);
    whirlGroup.add(label.sprite);
    whirlLabelSprite = label.sprite; // v7.3b: aturan sembunyi label 3D
    scene.add(whirlGroup);
  }

  // Badai: gugus bola kelabu transparan + label; posisi disinkron tiap frame.
  // (Sengaja kecil & terang — gugus besar gelap menutupi laut di screenshot.)
  const stormMat = new THREE.MeshPhongMaterial({ color: 0x6a6a7a, transparent: true, opacity: 0.35, shininess: 0 });
  for (const s of (world?.hazards?.storms ?? [])) {
    const g = new THREE.Group();
    g.position.set(s.x, 0, s.y);
    for (let i = 0; i < 3; i += 1) {
      const a = (i / 3) * Math.PI * 2;
      const blob = new THREE.Mesh(new THREE.SphereGeometry(30, 12, 10), stormMat);
      blob.position.set(Math.cos(a) * 40, 44 + (i % 2) * 12, Math.sin(a) * 40);
      blob.scale.y = 0.75;
      g.add(blob);
    }
    const label = new LabelSprite(70, 22, 20);
    label.setText('BADAI');
    label.sprite.position.set(0, 82, 0);
    g.add(label.sprite);
    stormLabels.push(label.sprite); // v7.3b: aturan sembunyi label 3D
    scene.add(g);
    stormGroups.push(g);
  }

  // Panduan rute: garis putus-putus merah kapal->tujuan + cincin berdenyut
  // + label tujuan (atau WAYPOINT bila waypoint aktif).
  const guideGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
  guideLine = new THREE.Line(guideGeo, new THREE.LineDashedMaterial({ color: 0xd7263d, dashSize: 20, gapSize: 14, transparent: true, opacity: 0.9 }));
  guideLine.frustumCulled = false;
  scene.add(guideLine);
  guideRing = new THREE.Mesh(new THREE.RingGeometry(10, 16, 24), new THREE.MeshBasicMaterial({ color: 0xd7263d, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }));
  guideRing.geometry.rotateX(-Math.PI / 2);
  guideRing.position.y = 3;
  scene.add(guideRing);
  guideLabel = new LabelSprite(150, 28, 20);
  scene.add(guideLabel.sprite);
}

// Bangun satu kapal 3D dari geometri. Haluan +X lokal; putar group dengan
// rotation.y = -heading agar haluan mengarah ke heading dunia.
function buildShip(kind) {
  const d = SHIP_DIMS[kind] || SHIP_DIMS.prau;
  const group = new THREE.Group();
  const L = d.len;
  const B = d.beam;
  // Lambung: outline dari atas (haluan runcing di +X), extrude jadi 3D.
  const s = new THREE.Shape();
  s.moveTo(L / 2, 0);
  s.quadraticCurveTo(L * 0.32, B * 0.5, L * 0.05, B * 0.5);
  s.lineTo(-L * 0.32, B * 0.42);
  s.quadraticCurveTo(-L * 0.5, B * 0.30, -L * 0.5, 0);
  s.quadraticCurveTo(-L * 0.5, -B * 0.30, -L * 0.32, -B * 0.42);
  s.lineTo(L * 0.05, -B * 0.5);
  s.quadraticCurveTo(L * 0.32, -B * 0.5, L / 2, 0);
  const hullGeo = new THREE.ExtrudeGeometry(s, { depth: 7, bevelEnabled: true, bevelThickness: 1.5, bevelSize: 1.5, bevelSegments: 1 });
  hullGeo.rotateX(-Math.PI / 2);
  const hull = new THREE.Mesh(hullGeo, new THREE.MeshPhongMaterial({ color: d.hull, shininess: 25 }));
  group.add(hull);
  // Geladak kayu terang (sedikit lebih kecil dari outline lambung).
  const deckShape = new THREE.Shape();
  const k = 0.88;
  deckShape.moveTo((L / 2) * k, 0);
  deckShape.quadraticCurveTo((L * 0.32) * k, (B * 0.5) * k, (L * 0.05) * k, (B * 0.5) * k);
  deckShape.lineTo((-L * 0.32) * k, (B * 0.42) * k);
  deckShape.quadraticCurveTo((-L * 0.5) * k, (B * 0.30) * k, (-L * 0.5) * k, 0);
  deckShape.quadraticCurveTo((-L * 0.5) * k, (-B * 0.30) * k, (-L * 0.32) * k, (-B * 0.42) * k);
  deckShape.lineTo((L * 0.05) * k, (-B * 0.5) * k);
  deckShape.quadraticCurveTo((L * 0.32) * k, (-B * 0.5) * k, (L / 2) * k, 0);
  const deckGeo = new THREE.ShapeGeometry(deckShape);
  deckGeo.rotateX(-Math.PI / 2);
  const deck = new THREE.Mesh(deckGeo, new THREE.MeshPhongMaterial({ color: 0xc9a35c, shininess: 10 }));
  deck.position.y = 8.6;
  group.add(deck);
  // Bayangan garis air (elips gelap di bawah kapal) supaya kapal "duduk" di laut.
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(1, 24),
    new THREE.MeshBasicMaterial({ color: 0x062a26, transparent: true, opacity: 0.28, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.scale.set(L * 0.68, B * 0.85, 1);
  shadow.position.y = 1.5;
  group.add(shadow);
  shadowMeshes.push(shadow); // v7.3: disembunyikan di kualitas rendah
  // Tiang + layar menggembung (bidang melengkung, dua sisi).
  const mastMat = new THREE.MeshPhongMaterial({ color: 0x5b3a1a, shininess: 10 });
  const battenMat = new THREE.MeshPhongMaterial({ color: 0x8a6a3a, shininess: 5 });
  const seamMat = new THREE.LineBasicMaterial({ color: 0xb4a588 });
  const sailMat = new THREE.MeshPhongMaterial({ color: d.sail, side: THREE.DoubleSide, shininess: 8 });
  // v=0 di kaki layar: perut lebih dalam di bawah, mendatar dekat yard.
  const sailPoint = (u, v) => new THREE.Vector3(
    (u - 0.5) * d.sailW * (1 - 0.22 * v),
    (v - 0.5) * d.sailH,
    6.4 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v) * (1.35 - 0.7 * v)
  );
  const flags = [];
  for (const mx of d.masts) {
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.6, 32, 8), mastMat);
    mast.position.set(mx, 8.5 + 16, 0);
    group.add(mast);
    const sailGeo = new THREE.PlaneGeometry(d.sailW, d.sailH, 12, 12);
    const sp = sailGeo.attributes.position;
    for (let i = 0; i < sp.count; i += 1) {
      const u = sp.getX(i) / d.sailW + 0.5;
      const v = sp.getY(i) / d.sailH + 0.5;
      const p = sailPoint(u, v);
      sp.setXYZ(i, p.x, p.y, p.z);
    }
    sailGeo.computeVertexNormals();
    const sail = new THREE.Mesh(sailGeo, sailMat);
    sail.rotation.y = Math.PI / 2;
    sail.position.set(mx, 8.5 + 19, 0);
    group.add(sail);
    for (const v of [0, 1]) {
      const spar = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, d.sailW * (1 - 0.22 * v) + 1.2, 8), mastMat);
      spar.rotation.z = Math.PI / 2;
      spar.position.y = (v - 0.5) * d.sailH;
      sail.add(spar);
    }
    for (const v of [0.25, 0.5, 0.75]) {
      const points = Array.from({ length: 13 }, (_, i) => sailPoint(i / 12, v));
      const batten = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 24, 0.2, 5, false), battenMat);
      sail.add(batten);
    }
    for (const u of [0.25, 0.5, 0.75]) {
      // Kedua muka: jahitan tetap terlihat dari buritan pada material dua sisi.
      for (const offset of [-0.06, 0.06]) {
        const points = Array.from({ length: 13 }, (_, i) => {
          const p = sailPoint(u, i / 12);
          p.z += offset;
          return p;
        });
        sail.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), seamMat));
      }
    }
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(9, 5.5), new THREE.MeshPhongMaterial({ color: d.flag, side: THREE.DoubleSide }));
    flag.position.set(mx + 4.5, 8.5 + 33, 0);
    group.add(flag);
    flags.push(flag);
  }
  // Jib segitiga di haluan (dari ujung haluan ke tiang depan).
  const jibShape = new THREE.Shape();
  jibShape.moveTo(0, 0);
  jibShape.lineTo(0, 22);
  jibShape.lineTo(16, 0);
  jibShape.closePath();
  const jibGeo = new THREE.ShapeGeometry(jibShape);
  const jib = new THREE.Mesh(jibGeo, sailMat);
  // ShapeGeometry sudah di XY: sepanjang haluan +X, bukan melintang di YZ.
  jib.position.set(d.masts[d.masts.length - 1], 9, 0);
  group.add(jib);
  // Bowsprit (tiang miring di haluan).
  const bow = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 1.1, 14, 6), mastMat);
  bow.rotation.z = Math.PI / 2 - 0.5;
  bow.position.set(L / 2 + 4, 11, 0);
  group.add(bow);
  group.scale.setScalar(d.scale);
  return { group, flags };
}


export function snapCamera() {
  cameraSnapped = false;
}

// v7.3: kualitas render. Tinggi = pixel ratio min(dpr, 1,5) + bayangan.
// Rendah = pixel ratio 0,75 (lebih sedikit piksel dirender) + bayangan mati.
export function getQuality() { return quality; }
export function getPixelRatio() { return renderer ? renderer.getPixelRatio() : 1; }
export function setQuality(q) {
  quality = q === 'rendah' ? 'rendah' : 'tinggi';
  if (!renderer) return quality;
  if (quality === 'rendah') {
    renderer.setPixelRatio(0.75);
    for (const s of shadowMeshes) s.visible = false;
  } else {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    for (const s of shadowMeshes) s.visible = true;
  }
  return quality;
}

function updateCamera(world, dt) {
  const ship = world.ship;
  const fx = Math.cos(ship.heading);
  const fz = Math.sin(ship.heading);
  // Kanan kapal mengikuti cannon.js: heading + PI/2 = (-sin h, 0, cos h).
  const rx = -Math.sin(ship.heading);
  const rz = Math.cos(ship.heading);
  // v7: getar layar saat musuh menembak balik (world.shake 0 = tenang).
  // Acak kecil di posisi kamera saja — arah tatap tetap ke haluan.
  const sh = world.shake || 0;
  const ox = sh > 0 ? (Math.random() * 2 - 1) * sh * 10 : 0;
  const oz = sh > 0 ? (Math.random() * 2 - 1) * sh * 10 : 0;
  const tx = ship.x - fx * 200 + ox;
  const tz = ship.y - fz * 200 + oz;
  const ty = 165;
  if (!cameraSnapped) {
    camera.position.set(tx, ty, tz);
    cameraSnapped = true;
  } else {
    const dist = Math.hypot(camera.position.x - tx, camera.position.z - tz);
    if (dist > 700) {
      camera.position.set(tx, ty, tz);
    } else {
      const k = 1 - Math.exp(-3.5 * Math.max(0, dt));
      camera.position.x += (tx - camera.position.x) * k;
      camera.position.y += (ty - camera.position.y) * k;
      camera.position.z += (tz - camera.position.z) * k;
    }
  }
  // Menatap sedikit ke kanan haluan supaya busur meriam (sisi kanan) masuk
  // frame, bukan cuma laut lurus di depan.
  camera.lookAt(ship.x + fx * 90 + rx * 25, 12, ship.y + fz * 90 + rz * 25);
  camera.updateMatrixWorld();
}

// Rect panel HUD DOM (minimap, rute, angin, meriam, dsb.) dalam piksel
// kanvas 1280x800 — label 3D tidak boleh bersembunyi di balik panel.
// Dihitung sekali per frame di renderWorld (bukan per musuh).
const PANEL_IDS = ['topbar', 'windpanel', 'routepanel', 'minimap-wrap', 'cannonbar', 'cargopanel', 'hint', 'cargotoggle', 'message', 'tutorial'];
function collectPanelRects() {
  const rects = [];
  if (!gameCanvas) return rects;
  const cr = gameCanvas.getBoundingClientRect();
  if (cr.width <= 0 || cr.height <= 0) return rects;
  const sx = VIEW_WIDTH / cr.width;
  const sy = VIEW_HEIGHT / cr.height;
  for (const id of PANEL_IDS) {
    const el = document.getElementById(id);
    if (!el) continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    rects.push({
      left: (r.left - cr.left) * sx, right: (r.right - cr.left) * sx,
      top: (r.top - cr.top) * sy, bottom: (r.bottom - cr.top) * sy,
    });
  }
  return rects;
}

function clampEnemyLabel(entry, enemy) {
  const sprite = entry.label.sprite;
  const d = SHIP_DIMS[enemy.classId] || SHIP_DIMS.prau;
  const mastTop = Math.max(40.5, 27.5 + d.sailH / 2) + 2;
  const scale = entry.group.scale.y;
  let p;
  let width;
  let height;
  // Turunkan jangkar lebih dulu, tanpa pernah melewati puncak tiang/layar.
  for (let y = 64; ; y = Math.max(mastTop, y - 2)) {
    sprite.position.y = y;
    // Ikuti transform miring + turun juga, bukan posisi kapal sebelum karam.
    entry.group.localToWorld(tmpVec.set(0, y, 0));
    const wx = tmpVec.x; const wy = tmpVec.y; const wz = tmpVec.z;
    p = projectToScreen(wx, wz, wy);
    sprite.visible = !p.behind;
    if (p.behind) return;
    const depth = -tmpVec.set(wx, wy, wz).applyMatrix4(camera.matrixWorldInverse).z;
    const pixels = VIEW_HEIGHT * camera.projectionMatrix.elements[5] / (2 * depth);
    // Label tidak boleh mendominasi layar: meski musuh menempel kamera
    // (serangan jarak dekat — musuh mengejar kini rutin mendekat), lebar
    // layar label dibatasi ~520px. Cap lama (lebar layar − 80 = 1200px)
    // membuat label memenuhi layar saat musuh dekat kamera.
    // Nama + status pemburu di horizon tetap terbaca, termasuk cover.
    const fit = Math.min(Math.max(1, 340 / (150 * scale * pixels)), 520 / (150 * scale * pixels), 130 / (34 * scale * pixels));
    sprite.scale.set(150 * fit, 34 * fit, 1);
    width = sprite.scale.x * scale * pixels;
    height = sprite.scale.y * scale * pixels;
    if ((p.x >= 40 + width / 2 && p.x <= VIEW_WIDTH - 40 - width / 2
      && p.y >= 40 + height / 2 && p.y <= VIEW_HEIGHT - 40 - height / 2) || y === mastTop) break;
  }
  // Tinggi saja tidak dapat membetulkan tepi kanan/kiri atau jangkar di horizon.
  // Geser pusat billboard dalam piksel; posisi kapal dan jangkar tetap asli.
  let x = Math.max(40 + width / 2, Math.min(VIEW_WIDTH - 40 - width / 2, p.x));
  let y = Math.max(40 + height / 2, Math.min(VIEW_HEIGHT - 40 - height / 2, p.y));
  // Hindari panel HUD DOM (minimap, rute, angin, meriam): label tidak boleh
  // bersembunyi di balik panel. Dorong minimal ke arah yang membebaskan dari
  // SEMUA panel sekaligus (bukan cuma yang sedang ditabrak — panel kanan
  // membentuk kolom nyaris rapat sehingga dorongan kecil malah berosilasi).
  const hitsPanel = (cx, cy) => hudPanelRects.some((r) => cx - width / 2 < r.right - 2 && cx + width / 2 > r.left + 2 && cy - height / 2 < r.bottom - 2 && cy + height / 2 > r.top + 2);
  for (let i = 0; i < 8 && hitsPanel(x, y); i += 1) {
    const hit = hudPanelRects.find((r) => x - width / 2 < r.right - 2 && x + width / 2 > r.left + 2 && y - height / 2 < r.bottom - 2 && y + height / 2 > r.top + 2);
    if (!hit) break;
    const opts = [
      { dx: (hit.left + 2) - (x + width / 2) - 4, dy: 0 },
      { dx: (hit.right - 2) - (x - width / 2) + 4, dy: 0 },
      { dx: 0, dy: (hit.top + 2) - (y + height / 2) - 4 },
      { dx: 0, dy: (hit.bottom - 2) - (y - height / 2) + 4 },
    ].sort((a, b) => Math.abs(a.dx) + Math.abs(a.dy) - (Math.abs(b.dx) + Math.abs(b.dy)));
    let pushed = false;
    for (const o of opts) {
      const nx = x + o.dx;
      const ny = y + o.dy;
      if (nx - width / 2 < 40 || nx + width / 2 > VIEW_WIDTH - 40) continue;
      if (ny - height / 2 < 40 || ny + height / 2 > VIEW_HEIGHT - 40) continue;
      if (hitsPanel(nx, ny)) continue;
      x = nx; y = ny; pushed = true; break;
    }
    if (!pushed) break;
  }
  sprite.center.set(0.5 + (p.x - x) / width, 0.5 + (y - p.y) / height);
}

function syncEnemyShips(world) {
  const seen = new Set();
  for (const e of world.enemies) {
    seen.add(e);
    let entry = enemyShips.get(e);
    if (!entry) {
      const built = buildShip(e.classId);
      built.group.scale.multiplyScalar(1.35);
      scene.add(built.group);
      const label = new LabelSprite(150, 34, 30);
      label.sprite.material.fog = false;
      label.sprite.frustumCulled = false;
      label.setText(e.name.toUpperCase());
      label.sprite.position.set(0, 64, 0);
      built.group.add(label.sprite);
      entry = { ...built, label };
      enemyShips.set(e, entry);
    }
    entry.group.position.set(e.x, 0, e.y);
    entry.group.rotation.y = -e.heading;
    // v7.3: kapal tenggelam miring + turun ke air (progres dari sinkTimer).
    if (e.sinking) {
      const p = 1 - Math.max(0, e.sinkTimer) / 1.6;
      entry.group.rotation.z = p * 0.55;
      // Tiang/layar mencapai ~60 unit dunia: 12 meninggalkannya di atas
      // air saat timer 1,6 dtk habis, sehingga kapal tampak menghilang.
      entry.group.position.y = -p * 75;
    } else {
      entry.group.rotation.z = 0;
    }
    // v7: label membawa status AI musuh (MENGEJAR! / MENYERANG! /
    // MELARIKAN DIRI) — patroli tampil nama saja. setText hanya menggambar
    // ulang bila teks berubah, jadi murah per frame.
    const st = enemyStateLabel(e.state);
    entry.label.setText(st ? `${e.name.toUpperCase()} · ${st}` : e.name.toUpperCase());
    clampEnemyLabel(entry, e);
  }
  for (const [e, entry] of enemyShips) {
    if (!seen.has(e)) {
      scene.remove(entry.group);
      enemyShips.delete(e);
    }
  }
}

// Gambar satu frame 3D dari state world. dt = detik sejak frame sebelumnya
// (0 di mode screenshot — kamera langsung snap, air tetap bergelombang
// karena variasinya spasial, bukan hanya temporal).
export function renderWorld(world, dt = 0) {
  if (!renderer) return;
  time += Math.max(0, Math.min(dt, 0.1));
  const ship = world.ship;

  // Ombak: 3 gelombang sinus pada vertex air + normal ulang.
  if (waterPos) {
    const arr = waterPos.array;
    const base = waterBase;
    for (let i = 0; i < waterPos.count; i += 1) {
      const x = base[i * 3];
      const z = base[i * 3 + 2];
      arr[i * 3 + 1] = 1.4 * Math.sin(x * 0.012 + time * 1.1)
        + 1.0 * Math.sin(z * 0.017 - time * 0.8)
        + 0.6 * Math.sin((x + z) * 0.008 + time * 0.5);
    }
    waterPos.needsUpdate = true;
    waterMesh.geometry.computeVertexNormals();
  }

  // Kapal pemain: posisi + haluan + wake/foam menurut laju + kibar bendera.
  playerShip.group.position.set(ship.x, 0, ship.y);
  playerShip.group.rotation.y = -ship.heading;
  const speedK = Math.max(0, Math.min(1, ship.speed / 120));
  wakeMesh.material.opacity = 0.45 * speedK;
  foamMesh.material.opacity = 0.35 * speedK;
  foamMesh.scale.set(1.4 + speedK * 0.6, 0.8 + speedK * 0.4, 1);
  for (const f of playerShip.flags) f.rotation.y = Math.sin(time * 3) * 0.15;

  updateCamera(world, dt);
  hudPanelRects = collectPanelRects();
  syncEnemyShips(world);

  // Busur meriam: kuning bila siap, abu-abu bila isi ulang + label hitung mundur.
  // (Timer reload ada di world.cannons; ship.cannons = JUMLAH meriam = 8.)
  const leftReady = world.cannons.left <= 0;
  const rightReady = world.cannons.right <= 0;
  arcRight.material.color.setHex(rightReady ? 0xffd23f : 0x9aa0a6);
  arcRight.material.opacity = rightReady ? 0.14 : 0.08;
  arcLeft.material.color.setHex(leftReady ? 0xffd23f : 0x9aa0a6);
  arcLeft.material.opacity = leftReady ? 0.14 : 0.08;
  arcLabelRight.setText(rightReady ? 'BUSUR MERIAM' : `ISI ULANG ${world.cannons.right.toFixed(1)} dtk`);
  arcLabelLeft.setText(leftReady ? 'BUSUR MERIAM' : `ISI ULANG ${world.cannons.left.toFixed(1)} dtk`);

  // Pool bola meriam / asap / cipratan.
  for (let i = 0; i < ballPool.length; i += 1) {
    const b = world.cannonballs[i];
    const m = ballPool[i];
    if (b) {
      m.visible = true;
      m.position.set(b.x, 4, b.y);
    } else {
      m.visible = false;
    }
  }
  for (let i = 0; i < smokePool.length; i += 1) {
    const s = world.smokes[i];
    const m = smokePool[i];
    if (s) {
      m.visible = true;
      const age = (s.max - s.life) || 0;
      m.position.set(s.x, 10 + age * 8, s.y);
      const sc = 10 + s.size * 0.5 + age * 10;
      m.scale.set(sc, sc, 1);
      m.material.opacity = Math.max(0, Math.min(0.8, s.life * 0.9));
    } else {
      m.visible = false;
    }
  }
  for (let i = 0; i < splashPool.length; i += 1) {
    const s = world.splashes[i];
    const m = splashPool[i];
    if (s) {
      m.visible = true;
      m.position.set(s.x, 2.5, s.y);
      const sc = 1 + (1 - s.life) * 1.6;
      m.scale.set(sc, sc, 1);
      m.material.opacity = Math.max(0, s.life * 0.7);
    } else {
      m.visible = false;
    }
  }

  // v7.3: angka damage melayang — naik + memudar selama 1 detik
  // (pill emas = kena musuh, pill merah = kapal pemain kena).
  for (let i = 0; i < dmgPool.length; i += 1) {
    const n = world.damageNumbers[i];
    const label = dmgPool[i];
    if (n) {
      // v7.3: angka damage DI ATAS label musuh (label di 64 unit, angka di
      // 84) supaya tidak ketutup pill nama; naik + memudar selama 1 detik.
      // Warna: oranye terang = kena musuh (kontras di air tosca + layar
      // krem), merah + teks putih = kapal pemain kena.
      label.setText(n.text, n.red ? '#b52e39' : '#ff9e1b', n.red ? '#ffffff' : '#3d2c1e');
      const rise = (1 - n.life / n.max) * 40;
      label.sprite.position.set(n.x, 84 + rise, n.y);
      const p = projectToScreen(n.x, n.y, 84 + rise);
      const depth = -tmpVec.set(n.x, 84 + rise, n.y).applyMatrix4(camera.matrixWorldInverse).z;
      const pixels = VIEW_HEIGHT * camera.projectionMatrix.elements[5] / (2 * Math.max(1, depth));
      // Ukuran layar tetap: digit tidak mengecil di horizon / membesar
      // berlebihan di dekat kamera; fog tidak mencuci warna pill.
      label.sprite.scale.set(220 / pixels, 56 / pixels, 1);
      label.sprite.material.opacity = Math.min(1, Math.max(0, n.life / n.max) * 4);
      label.sprite.visible = !p.behind;
    } else {
      label.sprite.visible = false;
    }
  }

  // v7.3: label pelabuhan yang terpotong tepi layar disembunyikan (cacat
  // v7.2: pill "BA…" terpotong di latar layar akhir) — lebih baik hilang
  // daripada terpotong; muncul lagi begitu pelabuhan masuk frame.
  // v7.3b: sembunyikan juga label yang tertutup panel HUD (cacat cover v7.3:
  // label pulau di kiri-atas separuh ketutup panel ANGIN) — pill yang
  // menabrak panel disembunyikan, bukan ditumpuk di atas panel.
// v7.3b: satu aturan sembunyi untuk label 3D (pelabuhan/bad ai/pusaran):
// sembunyi bila terpotong tepi layar ATAU tertutup panel HUD (supaya tidak
// ada label yang mengintip dari balik panel / terpotong di tepi frame).
function labelHiddenAt(x, y, height) {
  const s = projectToScreen(x, y, height);
  if (s.behind || s.x < 110 || s.x > 1170 || s.y < 50 || s.y > 750) return true;
  for (const r of hudPanelRects) {
    if (s.x > r.left - 70 && s.x < r.right + 70 && s.y > r.top - 25 && s.y < r.bottom + 25) return true;
  }
  return false;
}

  // --- Label pelabuhan: sembunyikan bila di tepi layar atau di bawah panel
  // HUD (mis. ANGIN) supaya tidak terpotong / mengintip. (v7.3; diperbaiki
  // v7.3b: baca r.left/right/top/bottom — rect dari getBoundingClientRect.)
  for (let i = 0; i < portLabels.length; i += 1) {
    const p = PORTS[i];
    portLabels[i].sprite.visible = !labelHiddenAt(p.x, p.y, 62);
  }

  // Badai bergerak + pusaran berputar.
  if (world.hazards) {
    world.hazards.storms.forEach((s, i) => {
      if (stormGroups[i]) stormGroups[i].position.set(s.x, 0, s.y);
      // v7.3b: label BADAI ikut aturan sembunyi yang sama (pernah mengintip
      // dari balik panel ANGIN di cover + terpotong di tepi).
      if (stormLabels[i]) stormLabels[i].visible = !labelHiddenAt(s.x, s.y, 82);
    });
  }
  if (whirlGroup) {
    for (const child of whirlGroup.children) {
      if (child.userData.spin) child.rotation.z += child.userData.spin * Math.max(0, dt);
    }
    // v7.3b: label PUSARAN ikut aturan sembunyi yang sama.
    if (whirlLabelSprite && world.hazards?.whirlpool) {
      const w = world.hazards.whirlpool;
      whirlLabelSprite.visible = !labelHiddenAt(w.x, w.y, 30);
    }
  }

  // Panduan rute: ke waypoint bila ada, kalau tidak ke pelabuhan tujuan rute.
  const targetPort = routeTargetPort(world);
  const target = world.waypoint
    ? { x: world.waypoint.x, y: world.waypoint.y, name: 'WAYPOINT', isWaypoint: true }
    : targetPort
      ? { x: targetPort.x, y: targetPort.y, name: targetPort.name, isWaypoint: false }
      : null;
  if (target) {
    const pts = guideLine.geometry.attributes.position;
    pts.setXYZ(0, ship.x, 6, ship.y);
    pts.setXYZ(1, target.x, 6, target.y);
    pts.needsUpdate = true;
    guideLine.computeLineDistances();
    guideLine.visible = true;
    guideRing.visible = true;
    guideRing.position.set(target.x, 3, target.y);
    const pulse = 1 + 0.15 * Math.sin(time * 3);
    guideRing.scale.set(pulse, 1, pulse);
    guideLabel.setText(target.isWaypoint ? 'WAYPOINT' : `TUJUAN: ${target.name.toUpperCase()}`);
    guideLabel.sprite.position.set(target.x, 34, target.y);
    // v7.3b: label TUJUAN ikut aturan sembunyi yang sama — di cover, label
    // "TUJUAN: MALAKA" mengintip dari balik panel ANGIN (satu-satunya label
    // 3D yang belum masuk aturan; garis panduan merah tetap terlihat).
    guideLabel.sprite.visible = !labelHiddenAt(target.x, target.y, 34);
  } else {
    guideLine.visible = false;
    guideRing.visible = false;
    guideLabel.sprite.visible = false;
  }

  renderer.render(scene, camera);
}

// Proyeksi titik dunia (x, y, tinggi opsional) ke piksel layar 1280x800.
// Dipakai HUD untuk label musuh di luar layar. behind = di belakang kamera.
export function projectToScreen(x, y, height = 0) {
  if (!camera) return { x: 0, y: 0, behind: true, visible: false };
  tmpVec.set(x, height, y).project(camera);
  return {
    x: ((tmpVec.x + 1) / 2) * VIEW_WIDTH,
    y: ((1 - tmpVec.y) / 2) * VIEW_HEIGHT,
    behind: tmpVec.z > 1,
    visible: tmpVec.z < 1 && tmpVec.x >= -1 && tmpVec.x <= 1 && tmpVec.y >= -1 && tmpVec.y <= 1,
  };
}

// Raycast dari klik layar (koordinat NDC -1..1) ke bidang air y=0.
// Mengembalikan koordinat dunia {x, y} (dibatasi ke batas dunia) atau null.
export function pickWater(ndcX, ndcY) {
  if (!camera) return null;
  const ray = new THREE.Raycaster();
  ray.setFromCamera({ x: ndcX, y: ndcY }, camera);
  const o = ray.ray.origin;
  const d = ray.ray.direction;
  if (Math.abs(d.y) < 1e-6) return null;
  const t = -o.y / d.y;
  if (t < 0) return null;
  const px = o.x + d.x * t;
  const pz = o.z + d.z * t;
  return {
    x: Math.max(0, Math.min(WORLD_WIDTH, px)),
    y: Math.max(0, Math.min(WORLD_HEIGHT, pz)),
  };
}
