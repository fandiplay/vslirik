# VS Code 3D Kinetic Coding Typography & Reference Video Cloner — All-in-One AI Skill

**1 Skill All-in-One** siap pakai untuk **Antigravity, Claude Code, Cursor, dan Codex** — menggabungkan kemampuan utama membuat video **VS Code 3D Kinetic Coding Typography 1080×1920 @ 120fps** (gaya *"About You"* OLED monitor melengkung, kamera 3D After Effects Graph Editor, anti-burik TikTok HD 60fps) **SEKALIGUS** kemampuan forensik **membedah & meniru persis gaya video referensi apa pun** tanpa hasil *AI slop* atau *jedag-jedug*.

---

## Apa yang Didapat di Dalam 1 Folder Skill (`vscode-kinetic-typography/`)

### Mode A — Flagship VS Code 3D Coding Typography
- **1800R Curved OLED Monitor WebGL2 Engine (`templates/engine.js`)** — 100% *white-label* (nama brand, file, tab kedua, breadcrumbs, terminal, status bar, & ukiran monitor otomatis mengikuti brand kamu).
- **Pure `#000000` OLED Black & Zero Gradients** — tampilan gelap pekat, tajam, bebas kabut abu-abu.
- **After Effects Graph-Editor 3D Camera** — kurva `snapOut`, `whip`, `zolly` (*Hitchcock Vertigo dolly-zoom*), dan `float` Steadicam + 9-tap shutter motion blur, 32-tap f/1.4 bokeh DOF, Tiffen Black Pro-Mist 1/4, Kodak Vision3 halation, dan RGB subpixel OLED anti-moiré.
- **Interaksi VS Code Asli** — 3D IntelliSense autocomplete popup, *live selection & replace*, *error squiggles*, *diagnostic badges*, Minimap aktif, dan Live Terminal.
- **Otomasi Audio, Render 120fps & TikTok HD 60fps**:
  - `scripts/extract_audio_beats.mjs` — Potong klimaks lagu + deteksi BPM/beat phase + envelope 120Hz.
  - `scripts/render_120fps.mjs` — Render deterministik 1080×1920 @ 120fps Full HD.
  - `scripts/tiktok_prep.mjs` — Konversi 100% lokal **TikTok HD 60fps Anti-Burik** (`tmix` 2:1 shutter blend, H.264 High L4.2, Rec.709, `aq-mode=3` proteksi adegan gelap, FastStart `moov` sebelum `mdat`, ukuran aman < 72 MB, tanpa API hook/watermark).

### Baru di v10 (hasil dari job klien nyata)
- **Scroll seperti VS Code asli** — lagu panjang (60 detik+) bisa punya berapa pun baris kode; baris yang selesai naik halus ke atas, kode tidak pernah menabrak panel terminal.
- **Tombol tampilan siap pakai** di `choreography.js`: `blurAmount` (blur sinematik), `monitorFx` (efek monitor tipis), `darkFx` (grade dark aesthetic), `camBold` (kamera lebih berani), `moodShift`, `flareWindow`, `highlightWord`.
- **Teks full berwarna** sebagai default, suasana gelap tetap dari color grade.
- **Transkripsi lirik per kata** (`scripts/transcribe_lyrics.py`, faster-whisper) + `scripts/audio_envelopes.py`.
- **Panduan `references/production-lessons.md`** — aturan dari revisi klien: koreksi lirik, brand = judul lagu (tanpa watermark penjual), batas baris, kosakata kamera ("lebih berani", "sedikit menjauh"), alur revisi.

### Mode B — Forensic Reference Video Cloner (Tiru Persis Video Referensi)
- **`scripts/analyze_reference.mjs`**: Membedah `.mp4/.mov` referensi secara forensik (FPS, resolusi, deteksi *cut*, *contact sheet* 4×3, *keyframe* tiap adegan, dan *5-frame transition burst* untuk mengukur *motion blur* & *easing* aslinya).
- **9-Pillar `REFERENCE_DNA.md` & Doktrin Anti-AI-Slop / Anti-Jedag-Jedug**: Memaksa AI membaca pixel asli, memisahkan tegas elemen **2D** vs **kamera 3D**, dan melarang *jedag-jedug* atau tipografi kotak flat.
- **`scripts/ab_compare.mjs`**: Menyatukan `[REFERENSI | HASIL GENERATE]` berdampingan sehingga AI wajib mengaudit kemiripan visual sebelum render final.

---

## Persyaratan Sistem
- **Node.js 18+**
- **FFmpeg & FFprobe** di `PATH`
- **Playwright** (`npm install playwright && npx playwright install chromium`) untuk render MP4 otomatis

---

## Cara Pasang (1 Folder Saja!)

Salin folder **`vscode-kinetic-typography`** ke salah satu lokasi berikut:
- **Antigravity (Global — Windows)**: `C:\Users\<NAMA_USER>\.gemini\config\skills\vscode-kinetic-typography`
- **Antigravity (Global — macOS/Linux)**: `~/.gemini/config/skills/vscode-kinetic-typography`
- **Antigravity (Per-Project)**: `.agents/skills/vscode-kinetic-typography`
- **Claude Code (Per-Project)**: `.claude/skills/vscode-kinetic-typography`

---

## Contoh Prompt Siap Pakai

### 1. Buat Video Coding Typography VS Code Baru
> *"Pakai skill `vscode-kinetic-typography`. Ini laguku `lagu.mp3`, ambil bagian klimaks detik 120 sampai 156 (36 detik). Buat versi coding typography VS Code gaya 3D curved OLED monitor dengan brand `@NAMABRANDKU`, nama file `stayWithMe.ts`, audit visual dulu, lalu render 120fps FHD dan versi TikTok HD 60fps."*

### 2. Tiru Persis Video Referensi yang Kamu Punya
> *"Pakai skill `vscode-kinetic-typography` (Mode B Reference Cloner). Bedah video referensi `contoh_ref.mp4` ini pakai skrip analisisnya, kunci `REFERENCE_DNA.md`, pastikan tidak ada jedag-jedug atau AI slop, buat ulang video dengan gaya persis sama untuk lagu `laguku.mp3`, lalu buktikan kemiripannya lewat A/B compare sebelum render."*
