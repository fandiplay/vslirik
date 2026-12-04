# Kinetic Studio — VS Code 3D Kinetic Coding Typography

Studio web untuk mengubah lirik lagu menjadi video **kinetic coding typography** bergaya editor VS Code di monitor OLED melengkung (9:16, siap TikTok). Satu player menangani seluruh katalog; tiap lagu cukup berupa data di `songs/<slug>/`.

- Buat lagu manual dari file audio lokal + lirik tempelan dan sinkronisasi manual (tanpa Clipper). Impor YouTube tetap opsional melalui clipper-server.
- AI mengubah lirik menjadi "kode" + arahan kamera; editor bisa mereview timing per frasa/kata.
- Ekspor MP4 (H.264 + AAC) langsung di browser lewat WebCodecs, tanpa server render.

## Struktur

```
index.html                  daftar lagu (membaca /api/songs)
server.cjs                  server Node: file statis, API lagu, impor & sinkronisasi
ecosystem.config.cjs        konfigurasi PM2 (port 8790)
studio/                     engine WebGL2, player, editor "Lagu baru", alat build/render
  server/                   modul server: impor, LRCLIB, Whisper, alignment, lyric-code
songs/<slug>/               data per lagu: song.json, lyrics.txt, envelopes.json, audio.mp3*
browser-render/             bundle encoder MP4 di browser (Mediabunny + AAC WASM)
vscode-kinetic-typography/  skill AI asal (Claude Code / Antigravity / Cursor / Codex)
aitakatta-studio/           arsip riset referensi Aitakatta (REFERENCE_DNA, audit visual)
docs/                       catatan & pertimbangan desain
legacy/                     versi single-page lama (aitakatta.html + data.js + render-video.js)
aitakatta.html              redirect ke studio/player.html?song=aitakatta
```

\* File audio/video **tidak disimpan di git** (lihat [Media](#media)).

Detail format lagu, arahan koreografi, dan alur review ada di [`studio/README.md`](studio/README.md). Ekspor MP4 dijelaskan di [`browser-render/README.md`](browser-render/README.md).

## Persyaratan

- Node.js 20.12+ (memakai `process.loadEnvFile`)
- FFmpeg & FFprobe di `PATH` (untuk alat render/envelope)
- Opsional: Playwright Chromium untuk `studio/capture-previews.cjs` dan render offline

## Menjalankan

```sh
npm install
npm install --prefix studio
cp .env.example .env        # isi token & endpoint
npm run --prefix studio build
node server.cjs              # atau: pm2 start ecosystem.config.cjs
```

Buka `http://localhost:8790/`. Ekspor MP4 butuh konteks aman (HTTPS atau `localhost`).

Validasi katalog: `node studio/check-songs.mjs [slug]`.

## Konfigurasi & rahasia

Semua rahasia dibaca dari `.env` di root (lihat [`.env.example`](.env.example)):

| Variabel | Fungsi |
| --- | --- |
| `STUDIO_TOKEN` | Token fitur "Lagu baru" (min. 16 karakter) |
| `LYRIC_AI_URL`, `LYRIC_AI_KEY`, `LYRIC_AI_MODEL` | Endpoint AI (OpenAI-compatible) pembuat lirik-kode |
| `CLIPPER_URL`, `CLIPPER_TOKEN` | Opsional: clipper-server untuk impor YouTube saja; tidak dibutuhkan untuk audio lokal |
| `WHISPER_URL`, `WHISPER_MODEL`, `WHISPER_KEY` | Whisper untuk "Sync pakai Whisper" |
| `PORT`, `LRCLIB_URL` | Opsional |

`.env` dan `.env.*` (kecuali `.env.example`) di-ignore git. Jangan menaruh kunci langsung di kode atau `song.json`; kalau sebuah kunci sempat ter-commit, anggap bocor dan rotasi.

## Media

Audio (`*.mp3`, `*.wav`, `*.m4a`, `*.mpeg`) dan video (`*.mp4`, `*.mov`) di-ignore agar repo ringan dan materi berhak cipta tidak ikut terdistribusi. Setelah clone, letakkan `audio.mp3` di masing-masing `songs/<slug>/` (atau impor ulang lewat "Lagu baru"). Folder kerja `.work/` dan `songs/.tmp-*` juga tidak di-commit.

## Skill AI

Folder `vscode-kinetic-typography/` adalah skill all-in-one (Mode A: VS Code 3D coding typography, Mode B: forensic reference video cloner). Salin ke `.claude/skills/` atau lokasi skill agen lain. Deskripsi lengkap: [`docs/skill-vscode-kinetic-typography.md`](docs/skill-vscode-kinetic-typography.md) dan [`vscode-kinetic-typography/SKILL.md`](vscode-kinetic-typography/SKILL.md).

## Lisensi

MIT untuk kode repo ini. Library pihak ketiga di `browser-render/` mengikuti lisensinya masing-masing (`browser-render/licenses/`); font Cascadia Code di bawah SIL OFL (`studio/assets/CascadiaCode-LICENSE.txt`).
