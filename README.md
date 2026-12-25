# Dombarbar

Domba + barbar. Game adu seruduk 1 lawan 1 di browser. Pilih domba, kumpulkan power, seruduk lawan sampai darahnya habis.

Game dibuat dengan HTML, CSS, dan JavaScript biasa, tanpa build step. Gambar dibuat dengan canvas 2D, dan suara dibuat dengan Web Audio. Server online memakai Cloudflare Workers.

## Mode

| Mode    | Cara main                                     | Jalan di mana                                             |
| ------- | --------------------------------------------- | --------------------------------------------------------- |
| Sendiri | Lawan komputer: Santai, Biasa, atau Jago      | Semua browser                                             |
| Berdua  | Dua pemain di satu layar                      | Semua browser                                             |
| Online  | HP masing-masing, dengan antrean dan penonton | Lewat Cloudflare Workers, atau sebagai artifact di Claude |

## Menjalankan di komputer

1. Pasang Node.js 22 atau yang lebih baru.
2. Jalankan `git clone https://github.com/rachmizard/dombarbar`.
3. Buka folder repo.
4. Jalankan `npm install`.
5. Jalankan `npm run dev`.
6. Buka `http://localhost:8787`.

Untuk mencoba mode online sendirian, buka alamat itu di dua tab.

Kontrol papan ketik: `A` tangkis, `S` seruduk, `D` skill. Pemain 2: `J`, `K`, `L`.

## Isi repo

| Berkas                 | Isi                                                         |
| ---------------------- | ----------------------------------------------------------- |
| `index.html`           | Layar, gaya, dan tombol                                     |
| `sim.js`               | Aturan main dan lawan komputer. Murni, tanpa DOM            |
| `renderer.js`          | Gambar domba dan arena                                      |
| `audio.js`             | Musik kendang, musik laga, dan efek suara                   |
| `game.js`              | Kontrol, kamera, efek, dan mode online                      |
| `connection.js`        | Penghubung game ke server online                            |
| `server/index.js`      | Server online (Cloudflare Worker dan Durable Object)        |
| `wrangler.jsonc`       | Pengaturan Cloudflare                                       |
| `.assetsignore`        | Daftar berkas yang tidak disajikan ke pemain                |
| `tests/balance.js`     | Simulasi komputer lawan komputer untuk semua pasangan domba |
| `tests/server.mjs`     | Tes server online                                           |
| `tests/online.py`      | Tes laga online tiga pemain                                 |
| `tests/connection.py`  | Tes link undangan dan putus sambung                         |
| `tests/matchmaking.py` | Tes cari lawan acak                                         |
| `tests/music.py`       | Tes musik laga: pudar masuk, pudar keluar, dan pengulangan  |

Nama variabel, fungsi, dan komentar di kode memakai bahasa Inggris. Teks yang dilihat pemain tetap bahasa Indonesia.

## Mengubah keseimbangan domba

1. Buka `sim.js`.
2. Ubah angka di `RAMS`: `hp` (darah), `attack` (power), `speed` (lari), `chargeSpeed` (kecepatan pengukur power).
3. Jalankan `node tests/balance.js`.
4. Periksa peluang menang tiap domba. Targetnya mendekati 50%.

Rumus kerusakan ada di fungsi `strikeDamage`. Batas seruduk "Mantap" ada di `STRONG_POWER`. Jendela tangkis pas ada di `PERFECT_BLOCK_TICKS`.

## Musik laga

Musik laga adalah beat jedag-jedug asli, dibuat langsung oleh `audio.js` tanpa berkas suara. Musik masuk pelan-pelan saat laga mulai dan memudar saat pemenang diumumkan.

- Ubah nada dan pola di `BEAT_SECTIONS`. Satu teks adalah satu bar berisi 16 langkah.
- Ubah kecepatan di `BEAT_TEMPO`.
- Ubah berat kick di `KICK_DRIVE`. Makin tinggi, makin keras dan kasar.
- Ubah lama pudar di `SONG_FADE_IN_SECONDS` dan `SONG_FADE_OUT_SECONDS`.
- Ubah volume di `MUSIC_VOLUME`. Musik menu ikut berubah.

Untuk memakai lagu sendiri:

1. Siapkan lagu yang boleh kamu sebarkan. Repo dan situs game terbuka untuk umum.
2. Potong lagunya. Potongan 30 sampai 60 detik cukup, karena lagu diputar berulang.
3. Simpan sebagai `match-song.mp3` di folder utama repo. Lagu itu menggantikan beat bawaan.

## Cara kerja mode online

- Satu orang di kandang menjadi tuan rumah. HP tuan rumah menghitung laga dan membagikan hasilnya sekitar 20 kali per detik.
- HP lain hanya mengirim tombol yang ditekan. HP itu menebak ke depan dengan `sim.js` yang sama, supaya tombol terasa langsung.
- Kerusakan hanya diputuskan oleh tuan rumah.
- **Cari lawan acak** memasukkan pemain ke kandang yang baru berisi satu orang. Kalau tidak ada, ia membuka kandang sendiri dan menunggu. Laga mulai sendiri, dan lawan yang tidak kunjung siap dilewati.
- Jika tuan rumah keluar, pemain yang paling lama di kandang menggantikannya.
- Layar **Main online** menampilkan jumlah semua pemain yang sedang membuka game, termasuk yang di kandang dan yang sedang adu.

- Server hanya meneruskan data antar-HP. Server tidak tahu aturan main.

Di Claude, komunikasi memakai `room` bawaan (`window.claude.use("room")`). Di tempat lain, `connection.js` membuat objek dengan bentuk yang sama di atas WebSocket, jadi `game.js` tidak berbeda.

Kalau sambungan putus sebentar, HP menyambung lagi sendiri dan laga berlanjut. Kursi pemain disimpan 5 detik saat laga, dan 90 detik saat menunggu di kandang.

Server memercayai HP tuan rumah. Itu cukup untuk main dengan teman, tetapi pemain yang mengutak-atik kode bisa curang. Untuk peringkat umum, laga harus dihitung di server.

## Memasang di internet

Cara lewat dashboard Cloudflare, tanpa komputer:

1. Buat akun gratis di [dash.cloudflare.com](https://dash.cloudflare.com).
2. Buka **Workers & Pages**.
3. Pilih **Create application**.
4. Pilih **GitHub**.
5. Pilih repo `dombarbar`.
6. Pakai nama `dombarbar`. Nama ini harus sama dengan `name` di `wrangler.jsonc`.
7. Tekan **Save and Deploy**.
8. Buka alamat `workers.dev` yang muncul.

Setelah itu, setiap push ke `main` memasang versi baru.

Cara lewat terminal: jalankan `npx wrangler login`, lalu `npm run deploy`.

## Tes

```sh
npm run dev                 # biarkan berjalan di terminal lain
npm test                    # keseimbangan domba dan server

pip install playwright
playwright install chromium
python3 tests/music.py                          # musik laga, tanpa server
python3 tests/connection.py                     # link undangan dan putus sambung
python3 tests/matchmaking.py                    # cari lawan acak
python3 tests/online.py http://127.0.0.1:8787   # laga tiga pemain di server
python3 tests/online.py 90                      # laga dengan jeda jaringan tiruan 90 ms
```

## Lisensi font

Rammetto One (`title.woff2`) dan Baloo 2 (`baloo-*.woff2`) memakai SIL Open Font License 1.1. Teks lisensinya ada di folder `font-licenses`.
