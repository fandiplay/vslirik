#!/usr/bin/env node
/**
 * Render aitakatta.html jadi video MP4 vertikal (1080x1920, 30fps) + audio.
 *
 *   node render-video.js [output.mp4]
 *
 * Semua data (lirik, timing, audio, kecepatan, jeda) diambil dari data.js.
 * Opsi di bawah hanya untuk menimpa data.js kalau perlu:
 *   --lirik file.txt     lirik dari file lain
 *   --timing file.lrc    timing dari file LRC lain
 *   --audio lagu.mp3     file audio lain   (--no-audio = tanpa audio)
 *   --audio-offset X     waktu lagu di detik ke-0 file audio (kalau sudah dipotong)
 *   --speed 70 --jeda 3 --fps 30
 *
 * Audio otomatis dipotong mulai @start (atau timestamp pertama - @lead) dan
 * di-fade out di akhir. Butuh: playwright (Chromium) + ffmpeg di PATH.
 * Waktu di halaman dikendalikan penuh (page.clock), jadi tiap frame presisi.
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
const flag = (name) => { const i = args.indexOf(name); if (i === -1) return false; args.splice(i, 1); return true; };
const toSec = (v) => String(v).replace(",", ".").split(":").reduce((a, x) => a * 60 + parseFloat(x), 0);
const readLines = (f) => fs.readFileSync(f, "utf8").split(/\r?\n/).map((s) => s.trim());

const speed = opt("--speed", null);
const fps = Number(opt("--fps", 30));
const jeda = opt("--jeda", null);
const noAudio = flag("--no-audio");
let audio = opt("--audio", null);
let audioOffsetArg = opt("--audio-offset", null);
const lyricsFile = opt("--lirik", args[0] && !/\.(mp4|mov|webm)$/i.test(args[0]) ? args.shift() : null); // kompatibel: argumen lama [lyrics.txt]
const timingFile = opt("--timing", null);
const outFile = args[0] || "aitakatta.mp4";

const lyrics = lyricsFile ? readLines(lyricsFile) : null;
const times = timingFile
  ? readLines(timingFile).map((l) => l.match(/^\[?((?:\d+:)?\d+:\d+(?:[.,]\d+)?)\]?/)).filter(Boolean).map((m) => toSec(m[1]))
  : null;

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 540, height: 960 }, deviceScaleFactor: 2 });
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000); // bekukan waktu; maju hanya lewat runFor()
  await page.addInitScript(({ lyrics, speed, times, jeda }) => {
    window.__RENDER__ = true;
    window.__JEDA__ = jeda;
    window.__TIMES__ = times;
    window.__LYRICS__ = lyrics;
    window.__SPEED__ = speed;
  }, { lyrics, speed: speed === null ? null : Number(speed), times, jeda: jeda === null ? null : Number(jeda) });
  await page.goto("file://" + path.join(__dirname, "aitakatta.html"));
  await page.evaluate(() => document.fonts.ready);

  // data.js
  const data = await page.evaluate(() => window.AITAKATTA || null);
  if (!data && !lyrics) console.warn("! data.js tidak ditemukan / kosong, pakai lirik contoh");
  console.log(`📄 lirik: ${lyricsFile || "data.js"} · timing: ${timingFile || (data && data.timing ? "data.js" : "-")}`);
  if (!audio && !noAudio && data && data.audio) audio = path.resolve(__dirname, data.audio);
  if (noAudio) audio = null;
  if (audio && !fs.existsSync(audio)) { console.warn(`! audio ${audio} tidak ada, render tanpa audio`); audio = null; }
  const audioOffset = toSec(audioOffsetArg ?? (data && data.audioMulai) ?? 0);
  if (audio) console.log(`♪ audio: ${path.relative(process.cwd(), audio)}`);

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
  const songStart = await page.evaluate(() => window.__SONG_START__);
  await browser.close();

  if (audio) {
    const seek = Math.max(0, (songStart ?? audioOffset) - audioOffset);
    const tmp = outFile.replace(/\.mp4$/i, "") + ".noaudio.mp4";
    fs.renameSync(outFile, tmp);
    await new Promise((res, rej) => spawn("ffmpeg", [
      "-y", "-loglevel", "error", "-i", tmp, "-ss", seek.toFixed(3), "-i", audio,
      "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
      "-af", "afade=t=out:st=" + Math.max(0, frame / fps - 2).toFixed(2) + ":d=2",
      "-shortest", outFile,
    ], { stdio: "inherit" }).on("close", (c) => (c === 0 ? res() : rej(new Error("ffmpeg audio exit " + c)))));
    fs.unlinkSync(tmp);
    console.log(`\n♪ audio digabung mulai dari ${seek.toFixed(2)} detik di file audio`);
  }
  console.log(`\n✓ ${outFile} — ${(frame / fps).toFixed(1)} detik`);
})().catch((e) => { console.error(e); process.exit(1); });
