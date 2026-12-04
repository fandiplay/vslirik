// Validates every songs/<slug>/ (or the slugs given): song.json, audio, choreography, and that a song with
// both lyrics.txt and its own choreography shows exactly the rows written in lyrics.txt.
//   node studio/check-songs.mjs [slug…]
import { readFile, readdir, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { loadSong, SLUG } from './song.js';
import { parseCodeLyrics } from './lib.js';

const songsDir = new URL('../songs/', import.meta.url);
const slugs = process.argv.slice(2).length ? process.argv.slice(2)
  : (await readdir(songsDir, { withFileTypes: true })).filter(d => d.isDirectory() && !d.name.startsWith('.')).map(d => d.name).sort();
let failed = 0;
for (const slug of slugs) {
  try {
    if (!SLUG.test(slug)) throw new Error('nama folder harus huruf kecil, angka dan tanda hubung');
    const { song, choreo, audioUrl, dir } = await loadSong(new URL(`${slug}/`, songsDir), {
      readText: url => readFile(fileURLToPath(url), 'utf8'),
    });
    await stat(fileURLToPath(audioUrl)).catch(() => { throw new Error(`audio tidak ada: ${song.audio || 'audio.mp3'}`); });
    const rows = choreo.LINES.filter(line => !line.blank);
    const bad = rows.find(line => line.tokens.some(t => !(t.t0 >= 0 && t.t1 >= t.t0 && t.t1 <= choreo.META.duration + 1e-6)));
    if (bad) throw new Error(`timing token di luar 0–durasi pada baris ${bad.num}`);
    if (song.choreography && (song.lyrics || '').endsWith('.txt')) {
      const written = parseCodeLyrics(await readFile(fileURLToPath(new URL(song.lyrics, dir)), 'utf8')).rows.filter(r => !r.blank).map(r => r.code);
      const shown = rows.map(line => line.tokens.map(t => t.text).join('').trim());
      if (JSON.stringify(written) !== JSON.stringify(shown)) throw new Error(`${song.lyrics} berbeda dengan baris di ${song.choreography}`);
    }
    console.log(`✓ ${slug} · ${song.title} · ${choreo.META.duration}s · ${rows.length} baris · ${song.choreography || 'koreografi default'}`);
  } catch (error) { failed++; console.error(`✗ ${slug}: ${error.message}`); }
}
process.exit(failed ? 1 : 0);
