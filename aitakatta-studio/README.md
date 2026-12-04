# Aitakatta — VS Code kinetic studio

> **Arsip.** Kode studio sudah dipindah ke `../studio/` (satu player untuk semua lagu) dan data lagu ke
> `../songs/aitakatta/`. Folder ini hanya menyimpan riset referensi (`REFERENCE_DNA.md`, `ref_audit/`, `previews/`) dan
> master audio (`assets/`). Path kode dan perintah build di bawah sudah tidak berlaku; lihat `../studio/README.md`.

Preview: https://core.irengcloud.com/aitakatta.html

Audit gambar: https://core.irengcloud.com/aitakatta-studio/previews/index.html

Dibangun dari skill lokal `vscode-kinetic-typography`, lalu disesuaikan terhadap video WhatsApp yang diberikan. Dokumen pengamatan ada di `REFERENCE_DNA.md`. Gambar referensi, strip gerakan dan laporan probe berada di `ref_audit/`; seluruh screenshot hasil serta gambar perbandingan berada di `previews/`.

## Konten dan timing

- Audio: `../aitakatta-cut.mp3`, dipotong dari sumber `../aitakatta.mpeg` pada **01:59.80–03:10.70**, panjang decoded **70.90 detik**.
- Lirik asli yang diberikan pengguna: `lyrics.lrc` (12 frasa). Baris pertama mulai detik 3.00 di potongan.
- Bentuk kode: `choreography.js` (28 baris, termasuk jeda), menggantikan format function/comment lama sesuai izin pengguna. Semua kata utama diturunkan dari lirik; struktur if dan try/catch dipertahankan sesuai arahan terakhir. Tidak ada Seseorang, ragu, pesan terminal atau diagnosis rekaan. Onset tiap frasa mengikuti timestamp pengguna. Timing per kata/karakter di dalam frasa adalah pengarahan animasi, bukan hasil forced alignment/ASR.
- `../aitakatta.txt` berisi bentuk kode final beserta timestamp lagu aslinya. Build memverifikasi bahwa isinya sama dengan `LINES` dalam koreografi.
- Musik dianalisis dengan envelope 120Hz; estimasi pulsa half-time 96 BPM. Master WAV dengan fade akhir 0.4 detik ada di `assets/edit.wav`.

## Preview dan ekspor browser

Putar/jeda, ulang dan slider memakai posisi audio sebagai jam. Space untuk putar/jeda, R untuk ulang, H menyembunyikan kontrol. Tidak ada loop timer yang membuat animasi berjalan ketika audio diblokir.

Render MP4 memakai mesin WebGL2 yang sama. Default tetap **720×1280 / 40 fps**, sesuai pilihan pengguna; tersedia 1080×1920 dan 30/60 fps. Simulasi kamera internal 120Hz tidak berarti preview HP atau encoder perangkat selalu berjalan 120fps. Perangkat menerima frame dengan timestamp yang tetap dan proses menunggu encoder.

Video H.264 dan audio AAC disatukan ke MP4 Fast Start. Hardware encoder diutamakan jika didukung; fallback browser tetap tersedia. Audio memiliki fade akhir 0.4 detik. Canvas dipulihkan setelah selesai/batal, dan antrean frame/audio dibatasi. Rendering berhenti sementara jika tab disembunyikan.

Library ekspor `../browser-render/encoder.min.js` baru dimuat ketika render pertama dimulai. Font dan envelope tertanam dalam `studio.bundle.js`, sehingga preview tidak perlu CDN. File JavaScript berbentuk script biasa agar paket folder tetap dapat dibuka secara lokal; jika fetch audio lokal diblokir, pilih MP3 melalui kolom Audio.

Optimasi GPU: tekstur baris dibuat saat terlihat, lalu dilepas ketika baris sudah keluar dari viewport. Framebuffer lama dilepas saat berganti resolusi. Preview memakai DOF lebih ringan; ekspor memakai 32 sampel. Nilai font, warna, kamera dan scroll sama di kedua mode.

## Mengubah koreografi

```sh
npm install --prefix aitakatta-studio --no-audit --no-fund
npm run --prefix aitakatta-studio build
```

Untuk menyinkronkan ulang `aitakatta.txt` setelah sengaja mengubah teks/timing di `choreography.js`:

```sh
npm run --prefix aitakatta-studio build -- --sync-source
```

Input halaman ada di `shell.html`; app di `app.js`; engine salinan per lagu di `engine.js`. Template skill asli tidak diubah. Build menghasilkan `studio.bundle.js`, halaman root `../aitakatta.html`, serta halaman paket `index.html`. Font Cascadia Code memakai aset yang disediakan oleh skill.

## Memotret dan audit

```sh
node aitakatta-studio/capture-previews.cjs
```

Script memotret 12 momen di `previews/final/` dan menulis diagnostik (kamera finite, popup, scroll dan posisi baris terakhir). Semua screenshot disimpan dalam proyek sesuai permintaan pengguna. Perbandingan `previews/ab_*.jpg` menempatkan referensi di kiri dan Aitakatta di kanan. Lagu, panjang dan teks berbeda; pembandingan dilakukan pada struktur adegan yang sepadan, bukan timestamp identik.

## Render master opsional

Pengguna meminta tombol render browser, sehingga master 120fps sepanjang lagu tidak dijalankan otomatis. Alat master dan konversi dari skill tetap tersedia:

```sh
cd aitakatta-studio
STUDIO_URL='http://127.0.0.1:8790/aitakatta.html?capture=1' node render_120fps.mjs
node tiktok_prep.mjs output_vscode_120fps_fhd.mp4 aitakatta_60fps.mp4
```

Fungsi `window.__seek(t)` dan `window.webContentStudio` disediakan untuk render deterministik. Artefak master memakai `assets/edit.wav`; preset browser mengikuti opsi pengguna dan bukan klaim bahwa file telah diuji melalui unggahan TikTok.
