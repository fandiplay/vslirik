# Kinetic coding studio

Satu player untuk semua lagu. Tiap lagu hanya berupa data di `songs/<slug>/`; tidak ada HTML atau bundle per lagu.

```
index.html                     daftar lagu (entrypoint, membaca /api/songs)
studio/player.html?song=<slug> player + render MP4 di browser
studio/                        engine, player, build, alat render
songs/<slug>/
  song.json                    judul, artis, audio, start, duration, …
  lyrics.txt                   lirik-kode bertimestamp (format di bawah)
  audio.mp3                    potongan lagu yang dipakai (detik 0 = `start`)
  envelopes.json               {bpm, beatPhase, kick_120hz[], vocal_120hz[]} — opsional
  choreography.mjs             opsional: koreografi tangan (Aitakatta, Arah)
```

## Tampilan

UI (daftar lagu, "Lagu baru", kontrol player) memakai design system **IrengCloud** (artifact "IrengCloud",
versi 2 Des 2026): token dan komponen ada di `studio/irengcloud.css` (prefix `ic-`), tema terang/gelap mengikuti
perangkat; player selalu gelap. Canvas video tetap hitam OLED dan tidak terpengaruh.

## Menambah lagu

1. Buat folder `songs/<slug>/` (huruf kecil, angka, tanda hubung).
2. Isi `song.json`:
   ```json
   { "title": "Judul", "artist": "JKT48", "audio": "audio.mp3",
     "start": 119.8, "duration": 70.9, "lyrics": "lyrics.txt" }
   ```
   `start` = posisi detik ke-0 `audio.mp3` di lagu aslinya; `duration` = panjang potongan (detik).
   Opsional: `hold` (detik tahan baris terakhir sebelum kamera mundur), `meta` dan `palette` untuk menimpa
   nilai default engine (mis. `{"meta": {"camBold": 1.2, "accentCol": "#79d3ff"}}`).
3. Tulis `lyrics.txt`:
   ```
   # komentar
   [02:02.80] tak.pandai("ungkapkan");
   [02:07.84] dalam.kataKata();

   [02:32.84] try {
   [02:33.00]   "Walau kau tolak,";
   [02:34.60] } catch {
   [02:35.00]   "tak akan kusesali";
   [02:37.20] }
   [03:10.70]
   ```
   Timestamp = waktu lagu asli. Spasi setelah timestamp = indent. Baris kosong = bagian baru (kamera whip).
   Timestamp tanpa kode = akhir baris terakhir.
4. `node studio/check-songs.mjs <slug>` lalu buka `/studio/player.html?song=<slug>`.

Tanpa `choreography.mjs`, `default-choreography.js` membuat baris, warna token, dan kamera dari `lyrics.txt`,
dengan bahasa kamera Aitakatta: dekat ke kode, whip ke sisi lain di awal tiap frasa, shot lebar saat jeda
instrumental, lalu mundur memperlihatkan seluruh file di akhir. Arahan opsional di `lyrics.txt`:
```
@highlight suka            # kata yang disorot di semua kemunculannya
@climax 02:57.88           # baris puncak: zolly, warna menghangat, cahaya membesar
@cue zolly impact=0.8      # baris di bawahnya = awal frasa; whip (default) | zolly | wide
@cue ac=berharga           # nama fungsi muncul lewat popup autocomplete
[02:27.81] kamu.berharga("lebih dari siapa pun");
```
Bila ada `@cue` di file, hanya baris ber-`@cue` yang dianggap awal frasa (baris lanjutan tanpa whip).
Lagu buatan AI ditulis ulang dengan prompt terbaru lewat `node studio/recode.mjs <slug>` (yang lama → `lyrics.txt.bak`).
Koreografi sendiri adalah modul `export default (ctx) => ({META, PALETTE, LINES, CAMERA_SHOTS, …})`, dengan
`ctx = {song, lib, load(namaBerkas), envelope}`; lihat `songs/aitakatta/choreography.mjs`.

## Lagu baru dari YouTube (`/studio/new.html`)

1. Tempel link YouTube. clipper-server (`mode: "audio"`) hanya mengunduh audionya (plus subtitle buatan manusia
   bila ada) — tanpa speech recognition. Analisis selesai dalam belasan detik.
2. Studio mencari LRCLIB (AI menebak judul/artis asli dari judul video yang berantakan). Urutan pilihan:
   LRC bertimestamp yang durasinya sama dengan audio (±2 dtk, rilis yang sama → timestamp dipakai apa adanya) →
   subtitle manusia dari video → LRC durasi lain (MV/versi lain) → lirik polos. Selain yang pertama, waktunya
   ditandai perkiraan. Tidak ketemu? Cari manual di LRCLIB atau tempel lirik (polos atau LRC).
   **Sinkronkan manual**: klik baris tempat mulai, audio diputar dari 3 detik sebelumnya, tekan Spasi tepat saat
   tiap baris mulai dinyanyikan (dikurangi 0,15 dtk waktu reaksi); ⌫ mengulang baris, Esc selesai. Cukup
   sinkronkan baris di bagian yang akan dipotong.
3. Periksa lirik (klik baris untuk mendengar), pilih potongan, judul dan slug, lalu **Buat lagu**: audio dipotong
   (MP3 192k), envelope beat dihitung (`server/envelopes.mjs`), AI menulis kode dan arahan kamera (`@cue`) per baris lirik
   (`server/lyric-code.mjs`, divalidasi; baris yang gagal diganti konverter biasa), lalu `songs/<slug>/` ditulis
   dan diperiksa sebelum dipasang.

Konfigurasi di `.env` (tidak di-commit):

| Variabel | Keterangan |
|---|---|
| `STUDIO_TOKEN` | Token untuk membuat lagu; dimasukkan sekali di browser (localStorage) |
| `LYRIC_AI_URL`, `LYRIC_AI_KEY`, `LYRIC_AI_MODEL` | Endpoint OpenAI-compatible untuk menulis kode. Tanpa key, konverter biasa dipakai |
| `CLIPPER_URL`, `CLIPPER_TOKEN` | clipper-server (`~/autoGR-content/clipper-server`) |

File kerja sementara ada di `.work/<id>/` dan dihapus otomatis setelah 6 jam. Lagu yang sudah jadi bisa diedit
langsung di `songs/<slug>/lyrics.txt` (cukup muat ulang player).

## Review timing vokal

Setelah memilih potongan, jalankan **Sync pakai Whisper**. Di **Koreksi frasa dan kata**, klik Awal, Tengah, atau Akhir untuk mendengar frasa acuan. Jika semuanya bergeser seragam, isi offset dalam detik lalu tekan Geser. Untuk kesalahan setempat, ulangi frasanya, pilih kata dan simpan waktu mulainya pada jam audio asli. Editor menandai setiap kata sebagai Whisper, perkiraan, atau manual. Kamera dan aksen bisa dipilih per frasa. Menit koreksi timing dan visual bisa dicatat di bagian pemilihan potongan.

Studio menyimpan draf koreksi per impor di browser. Saat **Buat lagu** selesai, `lyrics.lrc` berisi timestamp frasa yang diperiksa dan `review.json` berisi waktu kata, aksen, pilihan kamera, serta catatan menit. Player membaca berkas review saat preview dan ekspor. Perintah recode boleh mengganti bentuk kode dan tetap memakai koreksi dari kedua berkas itu. Timestamp di berkas review dihitung dari awal lagu sumber.

Untuk menyelaraskan potongan lagu katalog yang memakai koreografi default, jalankan misalnya `node studio/sync-words.mjs that-s-so-true 0 25`. Kedua angka adalah detik dari awal klip. Perintah ini memakai konfigurasi Whisper yang sama dengan editor. Untuk pembaruan otomatis katalog, frasa diterapkan bila minimal 75% kata cocok dan awal frasanya berjarak paling jauh satu detik dari timestamp lama. Frasa dengan koreksi kata manual dilewati. Angka ini merupakan ambang pemilihan, bukan ukuran akurasi audio.

## Perintah

```sh
npm run --prefix studio build      # bundle player → studio/studio.bundle.js (hanya bila kode studio berubah)
npm run --prefix studio check      # validasi semua lagu
SONG=aitakatta node studio/capture-previews.cjs          # screenshot ke songs/<slug>/previews/
SONG=aitakatta node studio/render_120fps.mjs             # master 120fps (server di :8790)
node studio/tiktok_prep.mjs output_vscode_120fps_fhd.mp4 hasil_60fps.mp4
```

Server: `server.cjs` (pm2: `ecosystem.config.cjs`, port 8790). Alamat lama (`/aitakatta.html`,
`/arahsangcintadanbalasannya.html`, `/aitakatta.txt`, …) dialihkan ke struktur baru.
Halaman perlu dibuka lewat server (bukan `file://`), karena data lagu dimuat saat runtime.
