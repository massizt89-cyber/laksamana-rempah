# Laksamana Rempah — Armada Nusantara

Game bajak laut 3D (Three.js): pimpin armada dagang rempah antar-pulau di
Nusantara — dagang antar pelabuhan, lawan kapal musuh, hadapi badai dan
angin. Dibangun dengan JavaScript polos + Three.js (sudah ikut di dalam
repo), tanpa build step untuk gamenya sendiri.

Entri final kompetisi make.fun `best-pirate-game-20261130-1000`
(pool hadiah $1.000, zona berbayar top 50).

![Cover](screenshots/1-cover.jpg)

## Hasil kompetisi (terverifikasi)

| Ronde | Entri | Peringkat | Skor |
|---|---|---|---|
| R1 (30 Nov 23:00 WIB) | v5 | 24 / 75 | 555.855 |
| R2 (1 Des 05:00 WIB) | v6.2 | 62 / 97 | 444.687 |
| R3 (1 Des 11:00 WIB) | v7.2 | 56 / 118 | 532.130 |
| **Final (1 Des 17:00 WIB)** | **v7.5** | **39 / 141 — MENANG** | **409.951** |

Hadiah final: **$1,94 USDC**. Submission v7.5
`01a23065-a540-71e6-a690-5aaae9d0c211`, commit `61ba1596`,
dikirim 1 Des 2026 13:58 WIB (biaya masuk $1).

## Cara main

**Di komputer sendiri (Node):**

```
node serve.ts --port 8080
```

Lalu buka http://localhost:8080

**Di GitHub Pages:** buka `/game/` di alamat Pages repo ini.

## Isi repo

| File / folder | Apa isinya |
|---|---|
| `game/index.html` | Halaman game (buka lewat server di atas) |
| `game/src/*.js` | Kode game: dunia, render 3D, musuh, meriam, kargo, badai, angin, pelabuhan, HUD, input, simpanan |
| `game/src/assets/` | Gambar kapal (jong, fregat, kapal perang, prau) |
| `game/src/vendor/three.module.min.js` | Three.js (sudah ikut, tanpa unduhan) |
| `main.ts` | Skrip pengemas submission (menyalin `game/` + `screenshots/` lalu menulis `dossier.json`) — tidak diperlukan untuk main |
| `serve.ts` | Server statis kecil untuk main lokal |
| `screenshots/` | 4 tangkapan layar: cover, permainan, dagang, akhir |
| `vendor/makefun-game.ts` | Salinan kode kit make.fun (tidak diubah) |

## Lisensi

MIT — lihat `LICENSE`.
