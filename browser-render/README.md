# Ekspor MP4 lokal

Buka `aitakatta.html`, tekan **Render MP4**, pilih resolusi dan fps, lalu **Mulai render**. Default 720×1280 / 40 fps. Jika browser memblokir pembacaan MP3 saat membuka HTML lokal, pilih `aitakatta-cut.mp3` pada kolom Audio. Hasil H.264 + AAC disatukan sebagai MP4 dengan metadata di depan (fast start); simpan lewat Unduh atau Bagikan.

Tidak memerlukan CDN, server render, atau instalasi untuk pengguna. WebCodecs memerlukan konteks aman (HTTPS, localhost, atau file lokal yang dianggap aman oleh browser). Browser memeriksa dukungan H.264 sesuai resolusi/fps, mengutamakan encoder hardware, lalu mencoba encoder bawaan. GPU WebGL menggambar adegan kode dan kamera; encoder AAC WASM yang dibundel dipakai jika AAC bawaan tidak tersedia. Tidak ada jaminan seluruh proses memakai GPU atau dapat selesai dalam waktu nyata pada perangkat tertentu.

Setiap frame memiliki timestamp eksplisit. Export menunggu encoder (backpressure), sehingga proses lambat tidak membuang frame. Tab yang disembunyikan menjeda proses tanpa mengubah durasi output. Kontrol preview tidak ikut video. Audio dan timeline memakai offset yang sama; pemilihan berkas Audio hanya mengganti sumber untuk ekspor.

Kode aplikasi berada di `../studio/app.js`; engine di `../studio/engine.js`. Renderer memakai font, warna token, timing ketik dan proyeksi kamera dari adegan yang ada. Raster teks menggunakan Canvas 2D, sementara perspektif, blur, refleksi, vignette dan grain digabung lewat WebGL. Memori encoder dibatasi dengan penambahan frame/audio bergiliran. MP4 final disimpan dalam RAM; ukuran bergantung pada resolusi, bitrate dan isi adegan.

## Preview sementara pada domain Core

`pm2 start ecosystem.config.cjs --only aitakatta-preview` menyajikan halaman, audio, bundle studio dan library encoder di port 8790. Domain `https://core.irengcloud.com/aitakatta.html` sudah diuji sebagai konteks aman dengan render H.264 + AAC. Server menerima range request agar audio dapat dicari ke posisi tertentu. Proses `kanata-core` sedang berhenti; keduanya memakai port yang sama.

Untuk mengembalikan layanan Core setelah selesai meminjam domain:

```sh
pm2 stop aitakatta-preview
pm2 restart kanata-core
```

Preview tidak disimpan sebagai konfigurasi startup PM2 global. PHP `php -S 0.0.0.0:8790` dari direktori repo juga bisa menyajikan aset, setelah proses preview PM2 dihentikan. URL di browser tetap harus HTTPS agar WebCodecs tersedia.

## Membangun ulang library bawaan

Jalankan dari root repo:

```sh
npm install --prefix browser-render --no-audit --no-fund
npm run --prefix browser-render build
```

Ini hanya workflow pengembangan; bundle lokal `encoder.min.js` cukup untuk penggunaan. Versi dipatok pada `package.json`. Library diambil tanpa perubahan dari paket npm:

- [Mediabunny 1.66.5](https://registry.npmjs.org/mediabunny/-/mediabunny-1.66.5.tgz), MPL-2.0, sumber disertakan dalam tarball (`src/`).
- [AAC encoder 1.66.5](https://registry.npmjs.org/@mediabunny/aac-encoder/-/aac-encoder-1.66.5.tgz), MPL-2.0, sumber bridge/worker di `src/`.
- AAC worker memuat build FFmpeg LGPL-2.1+ tanpa GPL/nonfree. Sumber FFmpeg dan resep build: [upstream extension](https://github.com/Vanilagy/mediabunny/tree/v1.66.5/packages/aac-encoder). Teks lisensi ada di `licenses/`.

Library bundler esbuild hanya dipakai saat membangun, bukan dimuat oleh pengguna. Bundle dimuat secara lokal hanya saat render dimulai; preview tidak perlu mengunduh encoder. Simpan folder browser-render bersama folder studio untuk penggunaan offline.
