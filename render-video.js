#!/usr/bin/env node
/**
 * Render aitakatta.html jadi video MP4 vertikal (1080x1920, 30fps).
 *
 *   node render-video.js [lyrics.txt] [output.mp4] [--speed 70] [--fps 30]
 *
 * - lyrics.txt : satu baris = satu baris lirik (default: lyrics.txt, fallback lyrics.example.txt)
 * - Butuh: playwright (Chromium) + ffmpeg di PATH.
 *
 * Waktu di halaman dikendalikan penuh (page.clock), jadi tiap frame direkam
 * dengan timing yang presisi — hasil video mulus walau render-nya lambat.
 */
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");
const { chromium } = require("playwright");

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(name);
  if (i === -1) return def;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
};
const speed = Number(opt("--speed", 70));
const fps = Number(opt("--fps", 30));
let lyricsFile = args[0] || "lyrics.txt";
const outFile = args[1] || "aitakatta.mp4";

if (!fs.existsSync(lyricsFile)) {
  const fallback = path.join(__dirname, "lyrics.example.txt");
  console.warn(`! ${lyricsFile} tidak ditemukan, pakai ${path.basename(fallback)}`);
  lyricsFile = fallback;
}
const lyrics = fs.readFileSync(lyricsFile, "utf8").split(/\r?\n/).map((s) => s.trim());
while (lyrics.length && !lyrics[lyrics.length - 1]) lyrics.pop();
if (!lyrics.some(Boolean)) throw new Error("File lirik kosong");

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 540, height: 960 }, deviceScaleFactor: 2 });
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000); // bekukan waktu; maju hanya lewat runFor()
  await page.addInitScript(({ lyrics, speed }) => {
    window.__RENDER__ = true;
    window.__LYRICS__ = lyrics;
    window.__SPEED__ = speed;
  }, { lyrics, speed });
  await page.goto("file://" + path.join(__dirname, "aitakatta.html"));
  await page.evaluate(() => document.fonts.ready);

  const ff = spawn("ffmpeg", [
    "-y", "-loglevel", "error",
    "-f", "image2pipe", "-framerate", String(fps), "-c:v", "mjpeg", "-i", "-",
    "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p",
    "-movflags", "+faststart", outFile,
  ], { stdio: ["pipe", "inherit", "inherit"] });
  const ffDone = new Promise((res, rej) => ff.on("close", (c) => (c === 0 ? res() : rej(new Error("ffmpeg exit " + c)))));

  const frameMs = 1000 / fps;
  const maxFrames = fps * 60 * 5; // batas aman 5 menit
  let frame = 0;
  for (; frame < maxFrames; frame++) {
    await page.clock.runFor(frameMs);
    const buf = await page.screenshot({ type: "jpeg", quality: 92 });
    if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once("drain", r));
    if (frame % fps === 0) process.stdout.write(`\r  rendering… ${(frame / fps).toFixed(0)}s`);
    if (await page.evaluate(() => window.__done)) break;
  }
  ff.stdin.end();
  await ffDone;
  await browser.close();
  console.log(`\n✓ ${outFile} — ${(frame / fps).toFixed(1)} detik, ${lyrics.filter(Boolean).length} baris`);
})().catch((e) => { console.error(e); process.exit(1); });
