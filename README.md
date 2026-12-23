# Dombarbar

Domba + barbar. Game adu seruduk 1 lawan 1 di browser. Pilih domba, kumpulkan power, seruduk lawan sampai darahnya habis.

Dibuat dengan HTML, CSS, dan JavaScript biasa. Tidak ada build step dan tidak ada dependensi. Gambar dibuat dengan canvas 2D, dan suara dibuat dengan Web Audio.

## Mode

| Mode | Cara main | Jalan di mana |
| --- | --- | --- |
| Sendiri | Lawan komputer: Santai, Biasa, atau Jago | Semua browser |
| Berdua | Dua pemain di satu layar | Semua browser |
| Online | HP masing-masing, dengan antrean dan penonton | Hanya sebagai artifact di Claude |

## Menjalankan di komputer

1. Jalankan `git clone https://github.com/rachmizard/dombarbar`.
2. Buka folder repo.
3. Jalankan `python3 -m http.server 8000`.
4. Buka `http://localhost:8000`.

Kontrol papan ketik: `A` tangkis, `S` seruduk, `D` skill. Pemain 2: `J`, `K`, `L`.

## Isi repo

| Berkas | Isi |
| --- | --- |
| `index.html` | Layar, gaya, dan tombol |
| `sim.js` | Aturan main dan lawan komputer. Murni, tanpa DOM |
| `ram.js` | Gambar domba dan arena |
| `suara.js` | Musik kendang dan efek suara |
| `game.js` | Kontrol, kamera, efek, dan mode online |
| `uji/keseimbangan.js` | Simulasi komputer lawan komputer untuk semua pasangan domba |
| `uji/online.py` | Tes mode online: tiga pemain dengan jaringan tiruan |

## Mengubah keseimbangan domba

1. Buka `sim.js`.
2. Ubah angka di `RAMS`: `hp` (darah), `atk` (power), `spd` (lari), `gs` (kecepatan pengukur power).
3. Jalankan `node uji/keseimbangan.js`.
4. Periksa peluang menang tiap domba. Targetnya mendekati 50%.

Rumus kerusakan ada di fungsi `sakit`. Batas seruduk "Mantap" ada di `MANTAP`. Jendela tangkis pas ada di `PAS`.

## Cara kerja mode online

- Satu orang di kandang menjadi tuan rumah. HP tuan rumah menghitung laga dan membagikan hasilnya sekitar 20 kali per detik.
- HP lain hanya mengirim tombol yang ditekan. HP itu menebak ke depan dengan `sim.js` yang sama, supaya tombol terasa langsung.
- Kerusakan hanya diputuskan oleh tuan rumah.
- Jika tuan rumah keluar, pemain yang paling lama di kandang menggantikannya.

Komunikasi memakai `room` dari Claude (`window.claude.use("room")`). Di luar Claude, misalnya di GitHub Pages, mode online tidak tersambung. Supaya online jalan di tempat lain, ganti `Net.room` di `game.js` dengan objek yang punya dua fungsi:

- `presence(patch)`: gabungkan `patch` ke keadaan pemain ini, lalu kirim ke semua orang. Nilai `null` menghapus kolom.
- `onPeers(fn, onError)`: panggil `fn({ peers })` setiap kali ada perubahan. Tiap peer berisi `{ peer, sameTab, kind, presence }`.

Contoh penggantinya ada di `uji/online.py` (`MOCK`), dan bisa ditiru dengan server WebSocket kecil.

## Tes

```sh
node uji/keseimbangan.js

pip install playwright
playwright install chromium
python3 uji/online.py 90     # 90 = jeda jaringan tiruan dalam milidetik
```

## Lisensi font

Rammetto One (`judul.woff2`) dan Baloo 2 (`baloo-*.woff2`) memakai SIL Open Font License 1.1. Teks lisensinya ada di folder `lisensi-font`.
