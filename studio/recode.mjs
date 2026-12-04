// Rewrites a generated song's lyrics.txt (code + camera direction) with the current AI prompt.
//   node studio/recode.mjs <slug> [<slug>…]
// Reads songs/<slug>/lyrics.lrc (the lines inside the cut) and song.json; keeps the old file as lyrics.txt.bak.
import { copyFile, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { parseLrc } from './lib.js';
import { loadSong } from './song.js';
import { lyricsToCode, toLyricsTxt } from './server/lyric-code.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.loadEnvFile(path.join(root, '.env'));
const ai = { url: process.env.LYRIC_AI_URL, key: process.env.LYRIC_AI_KEY, model: process.env.LYRIC_AI_MODEL };
if (!ai.key) throw new Error('LYRIC_AI_KEY belum diisi di .env');

for (const slug of process.argv.slice(2)) {
  const dir = path.join(root, 'songs', slug);
  const song = JSON.parse(await readFile(path.join(dir, 'song.json'), 'utf8'));
  if (song.choreography) { console.log(`${slug}: punya choreography.mjs sendiri, dilewati`); continue; }
  const end = song.start + song.duration;
  const lines = parseLrc(await readFile(path.join(dir, 'lyrics.lrc'), 'utf8')).filter(l => l.text && l.time >= song.start && l.time < end - 0.5);
  if (!lines.length) { console.log(`${slug}: lyrics.lrc kosong, dilewati`); continue; }
  const code = await lyricsToCode(lines, ai, { title: song.title, artist: song.artist });
  const nextTimes = lines.map((_, i) => Math.min(lines[i + 1]?.time ?? end, end));
  const lineEnd = Math.min(end - 0.3, lines.at(-1).time + 4.5);
  await copyFile(path.join(dir, 'lyrics.txt'), path.join(dir, 'lyrics.txt.bak')).catch(() => {});
  await writeFile(path.join(dir, 'lyrics.txt'), toLyricsTxt({ title: song.title, lines, rows: code.rows, sections: code.sections, direction: code.direction, start: song.start, lineEnd, nextTimes }));
  await loadSong(pathToFileURL(dir + '/'), { readText: url => readFile(fileURLToPath(url), 'utf8'), importModule: url => import(url) });
  const d = code.direction;
  console.log(`${slug}: ${code.engine} · ${lines.length} baris · zolly ${d.cues.filter(c => c.shot === 'zolly').length} · wide ${d.cues.filter(c => c.shot === 'wide').length} · impact ${d.cues.filter(c => c.impact).length} · ac ${d.cues.filter(c => c.ac).map(c => c.ac).join(',') || '-'} · highlight ${d.highlight ?? '-'} · climax ${d.climax ?? '-'}${code.problems.length ? ` · ditulis ulang: ${code.problems.length}` : ''}`);
}
