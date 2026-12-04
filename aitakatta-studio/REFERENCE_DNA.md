# Reference DNA — Aitakatta adaptation

Source: `WhatsApp Video 2026-12-03 at 09.33.21.mp4`. Measured 1080×1920, 120 fps, 41.038 s, H.264 / Rec.709 / AAC. Reference frames and continuous-motion strips are preserved under `ref_audit/`. Aitakatta remains the supplied 70.90-second song cut starting at 01:59.80 with a 3-second lead; this is an adaptation of the reference's visual grammar to different words and phrase lengths.

## 1. Color and black floor

Measured using decoded PNGs, reduced to 270×480 for comparison. `max(R,G,B) <= 3` covers 74.2% of the 6.16s frame, 68.3% at 10.26s and 70.3% at 34.88s. The unused background is black; there is no background gradient, smoke or colored spotlight. Selected post-grade median RGBs among lit, saturated pixels: cyan `(4,147,217)` at 10.26s and `(11,129,193)` at 34.88s; purple `(110,68,171)` at 10.26s; gold `(100,79,3)` and green `(2,91,48)` at 6.16s. These are encoded-frame measurements, not inferred source hex values. Use saturated cyan, violet, orange, gold and emerald source colors, then darken through the optical grade.

## 2. Spatial topology

All filmed content belongs to Domain C: one physically curved IDE surface with the code, tab bar, breadcrumbs, line highlight, caret, native autocomplete and terminal. Type sits slightly above the shell, with a small inverted reflection below the active row. Browser controls are outside the scene and never enter the MP4. No 2D character illustration or external caption layer is present.

## 3. Type anatomy

Upright Cascadia-style monospace with substantial weight. The reference does not use italic prose as its main subject. Use the kit's Cascadia Code locally. At macro scale, approximately 80–130px glyph height on a 1080×1920 frame, or 4–7% of frame height, depending on perspective and camera motion. The active typing row is around the middle/lower-middle of the frame (roughly 0.49–0.62H). Reveal is per character; the caret stays bright and narrow. Semantic code tokens have distinct colors; do not turn the scene into monochrome comments. The user explicitly approved replacing the old function/comment format. Use a continuous story in lyric-derived method calls plus the if and try/catch structures the user explicitly asked to keep. Do not add invented subjects, alternate emotions, diagnostics or terminal narrative.

## 4. Subject

Native VS Code chrome: titlebar, TypeScript tabs, breadcrumbs, gutter, indentation guides, active row, source-control marks, IntelliSense, diagnostics, Minimap and terminal. Preserve the supplied Aitakatta code and lyrics. Brand inside the IDE is AITAKATTA; do not copy `goldenBoy`, `pleaseDontCall` or the reference seller's identity.

## 5. Camera

Scene detector found no hard cuts across 41s. This does not imply a static camera: 5-frame strips at 3.6, 12.3 and 28.7s show continuous orbital/panning movement while characters appear. Reading holds float across the curved panel with alternating yaw and roll. Macro shots dominate, with occasional pullbacks showing context; the outro reveals the terminal. Keep smooth graph curves and precomputed 120Hz camera state. Reduce macro distances from the initial build by ~18%, and preserve extra room for autocomplete. No frame-rate-dependent camera state in exports.

## 6. Optical fingerprint

The focused row has a sharp bright core with a restrained halo, adjacent rows blur and darken, and a faint inverted active-row reflection remains visible. RGB subpixels are evident on the 1080p decoded reference. Black is preserved outside lit areas. Use the kit's curved glass, anti-moiré subpixels, lens DOF, short shutter blur, subtle halation, scanlines and lit-pixel grain. No broad fog or full-frame neon wash.

## 7. Pacing and music

The source uses continuous camera transitions at phrase boundaries and larger transitions at structural turns. It does not bounce on every kick. Aitakatta's measured envelope estimate is 96 BPM (half-time pulse); original user-provided lyric onsets remain authoritative. Word timings within a phrase are authored estimates from its text length and available singing window; no ASR transcript is treated as ground truth. Keep 3 seconds before the first lyric and an outro after the final phrase.

## 8. Forbidden

- No radial gradient or gray haze in unused space.
- No boxed subtitles, external lyric cards or HUD ornament.
- No mechanical beat-zoom on every kick.
- No italic, low-color prose as the primary typography treatment.
- No glyphs colliding with Minimap, and no code crossing into the terminal.
- No seller watermark, inline GitLens attribution, or inherited reference song names.
- No unsupported claim that a Redmi device guarantees real-time 40fps encoding.

## 9. A/B acceptance

Compare structural counterparts, not identical timestamps, because the songs and lengths differ. Inspect `previews/ab_*.jpg` plus the final contact sheet:

1. Pure black unused areas, no background tint; at least ~60% near-black pixels in the selected macro frames.
2. Monospace upright glyphs of comparable scale (4–7%H on typical reading holds), a narrow active caret, distinct cyan/violet/gold/green/orange code colors.
3. Perspective bank and continuous curved-panel movement; no sudden cut or flat slideshow. Native autocomplete is wholly inside the viewport.
4. Shallow focus and restrained reflection below the active row. Last code row remains above terminal (final row world Y = -300, terminal starts at -485).

Accepted differences: Aitakatta words, 28-row source with native scroll, phrase timing, and native song branding. Browser export stays at the user's requested 720p/40fps default, with 1080p and 60fps options; 120Hz is the internal motion simulation, not a claim of device playback performance.

Final text revision: `Seseorang`, `ragu`, invented diagnostic labels and all terminal messages are removed. Autocomplete contains only `berharga`, a word already in the lyric. The approved `if (ku.suka)` blocks remain; the refusal phrase is inside `try` / `catch` using the literal original lyric text.
