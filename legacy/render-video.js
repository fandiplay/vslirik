#!/usr/bin/env node
/**
 * Render aitakatta.html jadi video MP4 vertikal (1080x1920, 30fps).
 *
 *   node render-video.js [lyrics.txt] [output.mp4] [--speed 70] [--fps 30]
 *                        [--audio lagu.mp3] [--audio-offset 0] [--timing timing.lrc]
 *
 * - --jeda         : detik tahan di baris terakhir sebelum kamera mundur (default 3,
 *                    atau @jeda di file lirik).
 * - --timing       : file LRC ([mm:ss.xx] teks). Timestamp dipasang berurutan ke
 *                    baris isi lirik (komentar & pemanggilan), teksnya diabaikan.
 * - --audio        : gabungkan audio. Kalau lirik pakai timestamp, audio otomatis
 *                    dipotong mulai dari @start (atau timestamp pertama - @lead).
 * - --audio-offset : kalau file audio SUDAH dipotong, isi waktu lagu (mm:ss.xx
 *                    atau detik) yang jadi detik ke-0 file audio itu. Default 0.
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
const audio = opt("--audio", null);
const toSec = (v) => String(v).replace(",", ".").split(":").reduce((a, x) => a * 60 + parseFloat(x), 0);
const audioOffset = toSec(opt("--audio-offset", 0));
const timingFile = opt("--timing", null);
const jeda = opt("--jeda", null);
const times = timingFile
  ? fs.readFileSync(timingFile, "utf8").split(/\r?\n/)
      .map((l) => l.trim().match(/^\[?((?:\d+:)?\d+:\d+(?:[.,]\d+)?)\]?/))
      .filter(Boolean).map((m) => toSec(m[1]))
  : null;
if (timingFile) console.log(`⏱  ${times.length} timestamp dari ${timingFile}`);
let lyricsFile = args[0] || "lyrics.example.txt";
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
  await page.addInitScript(({ lyrics, speed, times, jeda }) => {
    window.__RENDER__ = true;
    window.__JEDA__ = jeda;
    window.__TIMES__ = times;
    window.__LYRICS__ = lyrics;
    window.__SPEED__ = speed;
  }, { lyrics, speed, times, jeda: jeda === null ? null : Number(jeda) });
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
  console.log(`\n✓ ${outFile} — ${(frame / fps).toFixed(1)} detik, ${lyrics.filter(Boolean).length} baris`);
})().catch((e) => { console.error(e); process.exit(1); });
