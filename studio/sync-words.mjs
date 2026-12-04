// Backfill word timing on an existing data-driven song using a window in clip time.
import { readFile, writeFile, rename, unlink } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { parseLrc } from './lib.js';
import { SLUG } from './song.js';
import { alignLyrics } from './server/align.mjs';
import { languageOf, transcribeRange } from './server/whisper.mjs';

const [slug, startArg, endArg] = process.argv.slice(2);
if (!SLUG.test(slug || '') || startArg == null || endArg == null) {
  throw new Error('Gunakan: node studio/sync-words.mjs <slug> <awal-klip-detik> <akhir-klip-detik>');
}
const dir = new URL('../songs/' + slug + '/', import.meta.url);
const read = name => readFile(new URL(name, dir), 'utf8');
const initial = await read('song.json');
const song = JSON.parse(initial);
if (song.choreography) throw new Error('Lagu ini memakai koreografi tangan.');
const from = Number(startArg), to = Number(endArg), offset = song.start ?? 0;
if (!(from >= 0 && to <= song.duration && to > from && to-from <= 480)) throw new Error('Rentang harus ada di dalam klip, maksimal 8 menit.');
try { process.loadEnvFile(fileURLToPath(new URL('../.env',import.meta.url))); } catch (e) { if (e.code !== 'ENOENT') throw e; }
if (!process.env.WHISPER_URL) throw new Error('WHISPER_URL belum diatur.');
const lines = parseLrc(await read('lyrics.lrc')).filter(l => l.text && l.time >= offset + from && l.time < offset + to);
if (!lines.length) throw new Error('Potongan ini tidak memuat awal frasa.');
const transcript = await transcribeRange(fileURLToPath(new URL(song.audio || 'audio.mp3',dir)), from, to, {
  url: process.env.WHISPER_URL, model: process.env.WHISPER_MODEL || 'large-v3-turbo', key: process.env.WHISPER_KEY,
}, { language: languageOf(lines.map(l => l.text).join(' ')) });
if (!transcript.length) throw new Error('Whisper tidak menghasilkan kata.');
const aligned = alignLyrics(lines, transcript.map(w => ({ ...w, start:w.start+offset, end:w.end+offset })));
const lock = new URL('.word-review.lock', dir);
await writeFile(lock, '', {flag:'wx'});
try {
  const current = await read('song.json');
  if (current !== initial) throw new Error('Data lagu berubah saat transkripsi. Ulangi.');
  const name = song.review || 'review.json';
  const review = song.review ? JSON.parse(await read(name)) : { lines:[] };
  const saved = new Map(review.lines.map(l => [l.time,l]));
  let updated = 0;
  for (const [i,line] of aligned.lines.entries()) {
    const original = lines[i], words = line.words || [];
    const count = words.filter(w => w.source === 'whisper').length;
    // Preserve approved edits and avoid applying a possible different chorus automatically.
    if (!line.matched || !words.length || count < 0.75 * words.length || Math.abs(original.time-line.time)>1) continue;
    const prior = saved.get(original.time);
    if (prior?.words?.some(w => w.source === 'manual')) continue;
    const rounded = words.map(word => ({
      ...word, start: Number(word.start.toFixed(3)), end: Number(word.end.toFixed(3)),
    }));
    saved.set(original.time, { ...prior, ...original, words: rounded });
    updated++;
  }
  if (updated) {
    const atomic = async (name, data) => {
      const temp = new URL('.' + randomUUID() + '.tmp',dir);
      try { await writeFile(temp, JSON.stringify(data,null,2)+'\n'); await rename(temp,new URL(name,dir)); }
      finally { await unlink(temp).catch(e => { if(e.code !== 'ENOENT') throw e; }); }
    };
    review.lines = [...saved.values()].sort((a,b) => a.time-b.time);
    await atomic(name,review);
    if (!song.review) await atomic('song.json',{...song,review:name});
  }
  console.log(`${slug}: ${updated}/${lines.length} frasa diperbarui. Frasa lainnya tetap memakai timing sebelumnya.`);
} finally { await unlink(lock); }
