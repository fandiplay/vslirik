import { lineKeys, reviewLine } from '../review.js';
// "Lagu baru": YouTube link → song folder.
//   1. analyze: clipper-server (mode "audio") downloads the track (and the video's human subtitles, if any); LRCLIB
//      is searched here (the AI names the song when the video title is messy). No speech recognition: a synced
//      LRC whose length matches the audio is used as is; anything else is marked as estimated, to be tap-synced.
//   2. the user reviews the timed lyrics (tap sync, LRCLIB pick or paste), picks the cut, title and slug.
//   3. create: cut the audio, compute envelopes, AI writes the code rows, write songs/<slug>/.
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeEnvelopes } from './envelopes.mjs';
import { alignLyrics } from './align.mjs';
import { cleanTitle, parseLyricsText, searchLyrics } from './lrclib.mjs';
import { guessSong, lyricsToCode, toLyricsTxt } from './lyric-code.mjs';
import { languageOf, transcribeRange } from './whisper.mjs';
import { loadSong, SLUG } from '../song.js';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SONGS = path.join(ROOT, 'songs');
const WORK = path.join(ROOT, '.work');
const TTL_MS = 6 * 3600_000;
const MAX_ACTIVE = 2;
const MAX_SONG_SEC = 15 * 60;

const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const sleep = ms => new Promise(r => setTimeout(r, ms));

export function slugify(text) {
  return String(text ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '') || 'lagu';
}

function run(bin, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    child.stdout.on('data', c => { out += c; });
    child.stderr.on('data', c => { err += c; });
    child.on('error', reject);
    child.on('close', code => code === 0 ? resolve(out) : reject(new Error(`${path.basename(bin)}: ${err.trim().slice(-300)}`)));
  });
}

/** Plain lyrics: estimated stamps spread over the track by letters per line (to be tap-synced). */
function spread(lines, duration) {
  const from = Math.min(10, duration * 0.05), to = duration * 0.92;
  const weights = lines.map(l => Math.max(4, l.text.replace(/\s/g, '').length));
  const total = weights.reduce((a, b) => a + b, 0);
  let at = from;
  return lines.map((l, i) => { const time = Math.round(at * 100) / 100; at += (to - from) * weights[i] / total; return { time, text: l.text, matched: false }; });
}

export class Imports {
  constructor({ clipper, ai, stt = null, ffmpeg = 'ffmpeg', ffprobe = 'ffprobe' }) {
    Object.assign(this, { clipper, ai, stt, ffmpeg, ffprobe });
    this.items = new Map();
    this.sweeper = setInterval(() => this.sweep().catch(() => {}), 10 * 60_000);
    this.sweeper.unref?.();
    this.sweep().catch(() => {});
  }

  view(item) {
    const { clipperJob, ...rest } = item;
    return rest;
  }

  async get(id) {
    let item = this.items.get(id);
    if (!item) item = await this.restore(id);
    if (!item) throw fail('Import tidak ditemukan (mungkin sudah kedaluwarsa).', 404);
    return item;
  }

  /** Saved after every step, so a server restart does not lose an import. */
  async persist(item) {
    const { clipperJob, ...state } = item;
    await writeFile(path.join(WORK, item.id, 'state.json'), JSON.stringify(state)).catch(() => {});
  }

  async restore(id) {
    try {
      const item = JSON.parse(await readFile(path.join(WORK, id, 'state.json'), 'utf8'));
      if (['queued', 'analyzing'].includes(item.status)) Object.assign(item, { status: 'error', phase: null, error: 'Server sempat restart saat menganalisis. Mulai lagi.' });
      if (item.status === 'syncing') Object.assign(item, { status: item.before ?? 'ready', before: undefined, phase: null, syncError: 'Server sempat restart saat sync Whisper. Coba lagi.' });
      if (item.status === 'creating') Object.assign(item, { status: 'error', phase: null, error: 'Server sempat restart saat membuat lagu. Tekan Buat lagu lagi.' });
      this.items.set(id, item);
      return item;
    } catch (_) { return null; }
  }

  async audioPath(id) { await this.get(id); return path.join(WORK, id, 'track.m4a'); }

  start(url) {
    if (typeof url !== 'string' || !/^https?:\/\/(?:www\.|m\.|music\.)?(?:youtube\.com|youtu\.be)\//.test(url.trim())) throw fail('Masukkan link YouTube.');
    if (!this.clipper?.url || !this.clipper?.token) throw fail('Server belum dikonfigurasi: CLIPPER_URL / CLIPPER_TOKEN.', 503);
    const active = [...this.items.values()].filter(i => ['queued', 'analyzing', 'creating', 'syncing'].includes(i.status)).length;
    if (active >= MAX_ACTIVE) throw fail('Masih ada proses lain. Coba lagi sebentar lagi.', 429);
    const item = {
      id: randomUUID(), url: url.trim(), status: 'queued', phase: 'antre', progress: null, error: null,
      title: null, channel: null, duration: null, lyrics: null, candidates: [], song: null, createdAt: Date.now(),
    };
    this.items.set(item.id, item);
    this.analyze(item).catch(error => Object.assign(item, { status: 'error', error: error.message, phase: null }))
      .finally(() => this.persist(item));
    return item;
  }

  async clipperFetch(pathname, init = {}) {
    const response = await fetch(`${this.clipper.url.replace(/\/$/, '')}${pathname}`, {
      ...init, headers: { Authorization: `Bearer ${this.clipper.token}`, 'Content-Type': 'application/json', ...init.headers },
    });
    return response;
  }

  async analyze(item) {
    const dir = path.join(WORK, item.id);
    await mkdir(dir, { recursive: true });
    Object.assign(item, { status: 'analyzing', phase: 'menghubungi clipper' });
    const created = await this.clipperFetch('/v1/youtube/jobs', { method: 'POST', body: JSON.stringify({ url: item.url, mode: 'audio', content: 'song' }) });
    const job = await created.json().catch(() => ({}));
    if (!created.ok) throw new Error(job.error || `clipper menolak (${created.status})`);
    item.clipperJob = job.id;
    const labels = { queued: 'antre di clipper', probing: 'membaca video', subtitles: 'mencari subtitle', lyrics: 'mencari lirik',
      downloading: 'mengunduh audio' };
    let state = job;
    for (let started = Date.now(); state.status !== 'done'; ) {
      if (state.status === 'error') throw new Error(state.error || 'clipper gagal');
      if (Date.now() - started > 30 * 60_000) throw new Error('clipper terlalu lama');
      await sleep(2000);
      const res = await this.clipperFetch(`/v1/youtube/jobs/${job.id}`);
      state = await res.json();
      if (!res.ok) throw new Error(state.error || `clipper (${res.status})`);
      Object.assign(item, { phase: labels[state.status] ?? state.status, progress: state.progress ?? null,
        title: state.title ?? item.title, channel: state.channel ?? item.channel, duration: state.durationSec ?? item.duration });
      if (item.duration && item.duration > MAX_SONG_SEC) throw new Error('Video terlalu panjang untuk satu lagu (maks 15 menit).');
    }

    item.phase = 'menyimpan audio'; item.progress = null;
    const file = await this.clipperFetch(`/v1/youtube/jobs/${job.id}/file`);
    if (!file.ok) throw new Error(`audio tidak bisa diambil (${file.status})`);
    await writeFile(path.join(dir, 'track.m4a'), Buffer.from(await file.arrayBuffer()));
    const probe = await run(this.ffprobe, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path.join(dir, 'track.m4a')]);
    item.duration = Math.round(Number(probe) * 100) / 100 || item.duration;

    const subs = await this.clipperFetch(`/v1/youtube/jobs/${job.id}/subtitles`);
    const transcript = subs.ok ? await subs.json() : null;
    await this.clipperFetch(`/v1/youtube/jobs/${job.id}`, { method: 'DELETE' }).catch(() => {});
    item.clipperJob = null;

    // The video's own human subtitles are timed to it; automatic captions are not lyrics.
    const human = transcript && !transcript.automatic && transcript.captions?.length >= 4 ? transcript : null;
    item.phase = 'mencari lirik di LRCLIB';
    item.candidates = await searchLyrics({ q: cleanTitle(item.title) }).catch(() => []);
    let pick = this.pickLyrics(item);
    if (!pick?.fits && this.ai?.key) {
      // Messy titles ("AITAKATTTA - JKT48 (Lirik Video)"): let the AI name the song, then search again.
      item.phase = 'menebak judul lagu (AI)';
      const guess = await guessSong(this.ai, { title: item.title, channel: item.channel }).catch(() => null);
      if (guess) {
        item.guess = guess;
        item.phase = `mencari "${guess.track}" di LRCLIB`;
        const more = [...await searchLyrics(guess).catch(() => []), ...await searchLyrics({ q: `${guess.track} ${guess.artist}`.trim() }).catch(() => [])];
        const seen = new Set(item.candidates.map(c => c.id));
        item.candidates.push(...more.filter(c => !seen.has(c.id) && seen.add(c.id)));
        pick = this.pickLyrics(item);
      }
    }
    if (pick?.fits || (pick && !human)) item.lyrics = this.fromCandidate(item, pick.candidate);
    else if (human) {
      item.lyrics = { source: 'youtube', found: true, note: 'Subtitle dari video ini, timestamp dipakai apa adanya.',
        lines: human.captions.map(c => ({ time: Math.round(c.start * 100) / 100, text: c.text, matched: true })) };
    } else {
      item.lyrics = { source: 'none', found: false, note: 'Lirik tidak ditemukan. Cari judul lain di LRCLIB atau tempel liriknya, lalu sinkronkan manual.', lines: [] };
    }
    const picked = item.lyrics?.source === 'lrclib' ? (item.candidates ?? []).find(c => item.lyrics.note.includes(`${c.track} — ${c.artist}`)) : null;
    item.suggested = { title: picked?.track || item.guess?.track || cleanTitle(item.title) || item.title, artist: picked?.artist || item.guess?.artist || '' };
    Object.assign(item, { status: 'ready', phase: null, progress: null });
  }

  /**
   * The LRCLIB entry to start from: a synced one as long as the audio (±2 s: the same release, so its stamps fit)
   * first, then the closest synced one, then plain lyrics. `fits` says whether its stamps can be trusted.
   */
  pickLyrics(item) {
    const usable = (item.candidates ?? []).filter(c => parseLyricsText(c.lyrics).length >= 4);
    const gap = c => Math.abs((c.duration ?? Infinity) - (item.duration ?? 0));
    const ranked = usable.sort((a, b) => (b.synced - a.synced) || (gap(a) - gap(b)));
    const candidate = ranked[0];
    return candidate ? { candidate, fits: candidate.synced && gap(candidate) <= 2 } : null;
  }

  /** Lyrics from one LRCLIB entry: its stamps when it fits the audio, else marked as estimates. */
  fromCandidate(item, c) {
    const lines = parseLyricsText(c.lyrics);
    const name = `LRCLIB: ${c.track} — ${c.artist}`;
    const fits = c.synced && Math.abs((c.duration ?? Infinity) - (item.duration ?? 0)) <= 2;
    if (lines[0].time == null) {
      return { source: 'lrclib', found: true, note: `${name} · lirik polos tanpa timestamp: waktunya dibagi rata, sinkronkan manual.`,
        lines: spread(lines, item.duration) };
    }
    const note = fits ? `${name} · durasinya sama dengan audio, timestamp dipakai apa adanya. Cek beberapa baris; yang meleset bisa disinkronkan manual.`
      : `${name} · durasi LRC ${Math.round(c.duration ?? 0)} dtk, audio ${Math.round(item.duration)} dtk (MV/versi lain?): timestamp belum tentu pas, sinkronkan manual.`;
    return { source: 'lrclib', found: true, note, lines: lines.map(l => ({ time: Math.min(l.time, item.duration), text: l.text, matched: fits })) };
  }

  async searchLrclib(id, query) {
    const item = await this.get(id);
    const results = await searchLyrics(query);
    item.candidates = results;
    return results.map(({ lyrics, ...r }) => ({ ...r, preview: lyrics.replace(/\[[^\]]*\]/g, '').trim().split('\n').slice(0, 4).join(' / ') }));
  }

  /** Pick an LRCLIB result or paste lyrics (LRC: stamps as they are; plain: estimates, to be tap-synced). */
  async setLyrics(id, { text, lrclibId }) {
    const item = await this.get(id);
    if (item.status !== 'ready' && item.status !== 'created' && item.status !== 'error') throw fail('Tunggu analisis selesai.', 409);
    if (lrclibId != null) {
      const c = item.candidates?.find(r => r.id === Number(lrclibId));
      if (!c) throw fail('Hasil LRCLIB tidak ditemukan; cari ulang.');
      item.lyrics = this.fromCandidate(item, c);
    } else {
      if (typeof text !== 'string' || !text.trim()) throw fail('Lirik kosong.');
      if (text.length > 20000) throw fail('Lirik terlalu panjang.');
      const lines = parseLyricsText(text);
      if (!lines.length) throw fail('Tidak ada baris lirik.');
      item.lyrics = lines[0].time != null
        ? { source: 'manual', found: true, note: 'Lirik tempelan · timestamp dipakai apa adanya.', lines: lines.map(l => ({ ...l, matched: true })) }
        : { source: 'manual', found: true, note: 'Lirik tempelan tanpa timestamp: waktunya dibagi rata, sinkronkan manual.', lines: spread(lines, item.duration) };
    }
    await this.persist(item);
    return item;
  }

  /**
   * "Sync pakai Whisper": Whisper listens to [start, end) of the track (the cut, plus a little room), and the lines
   * of `lyrics` (the editor's text) that fall there are re-timed to what it heard. Runs in the background.
   */
  async whisperSync(id, { lyrics, start, end }) {
    const item = await this.get(id);
    if (!['ready', 'created', 'error'].includes(item.status) || !item.duration) throw fail('Tunggu proses lain selesai.', 409);
    if (!this.stt?.url) throw fail('Server belum dikonfigurasi: WHISPER_URL.', 503);
    if (typeof lyrics !== 'string' || lyrics.length > 20000) throw fail('Lirik tidak valid.');
    const lines = parseLyricsText(lyrics);
    if (!lines.length) throw fail('Tidak ada baris lirik.');
    const from = Math.max(0, Number(start) - 3), to = Math.min(item.duration, Number(end) + 3);
    if (!(to - from >= 5)) throw fail('Pilih potongan dulu (Mulai dan Selesai).');
    if (to - from > 8 * 60) throw fail('Potongan terlalu panjang untuk Whisper (maks 8 menit).');
    Object.assign(item, { before: item.status, status: 'syncing', phase: 'Whisper mendengarkan vokal', progress: 0, syncError: null });
    this.runWhisperSync(item, lines, from, to)
      .catch(error => { item.syncError = `Sync Whisper gagal: ${error.message}`; })
      .finally(() => { Object.assign(item, { status: item.before, before: undefined, phase: null, progress: null }); return this.persist(item); });
    return item;
  }

  async runWhisperSync(item, lines, from, to) {
    const words = await transcribeRange(path.join(WORK, item.id, 'track.m4a'), from, to, this.stt, {
      ffmpeg: this.ffmpeg, language: languageOf(lines.map(l => l.text).join('')), onProgress: p => { item.progress = p; },
    });
    if (!words.length) throw new Error('tidak ada vokal yang terdengar di potongan ini');
    // Only lines that may be sung in the window take part (their stamps may be a few seconds off); with no stamps,
    // all of them.
    const timed = lines[0].time != null;
    const inside = lines.map((l, i) => i).filter(i => !timed || (lines[i].time >= from - 8 && lines[i].time < to + 8));
    if (!inside.length) throw new Error('tidak ada baris lirik di sekitar potongan; periksa timestamp-nya');
    const a = alignLyrics(inside.map(i => lines[i]), words);
    const before = new Map((item.lyrics?.lines ?? []).map(l => [`${l.time}|${l.text}`, l.matched]));
    const previous = new Map(lineKeys(item.lyrics?.lines ?? []).map((key,i) => [key,item.lyrics.lines[i]]));
    const keys = lineKeys(lines);
    const out = lines.map((l,i) => ({ ...reviewLine(l, lines[i+1]?.time ?? item.duration, previous.get(keys[i])), time: l.time ?? 0, text: l.text, matched: before.get(`${l.time}|${l.text}`) ?? true }));
    inside.forEach((i, k) => {
      const originalTime = lines[i].time;
      const inWindow = originalTime == null || (originalTime >= from && originalTime < to);
      if (inWindow || a.lines[k].matched) out[i] = a.lines[k];
    });
    for (let i = 1; i < out.length; i++) if (out[i].time < out[i - 1].time) out[i].time = out[i - 1].time + 0.3;
    const timeline = a.lines.flatMap(line => line.words || []);
    const matchedWords = timeline.filter(word => word.source === 'whisper').length;
    item.lyrics = { ...item.lyrics, found: true, lines: out,
      note: `Whisper: ${a.matched} dari ${a.total} baris di potongan cocok dengan vokal. ${matchedWords}/${timeline.length} kata pada frasa bertiming cocok dengan transkripsi. Yang lain masih perkiraan; cek atau sinkronkan manual.` };
  }

  /** Build songs/<slug>/ from the reviewed lyrics and the chosen cut. */
  async createSong(id, body) {
    const item = await this.get(id);
    if (!['ready', 'created', 'error'].includes(item.status) || !item.duration) throw fail('Analisis belum selesai.', 409);
    const title = String(body.title ?? '').trim().slice(0, 120);
    const artist = String(body.artist ?? '').trim().slice(0, 120);
    const slug = String(body.slug ?? '').trim();
    if (!title) throw fail('Judul wajib diisi.');
    if (!SLUG.test(slug) || slug.length > 60) throw fail('Slug hanya huruf kecil, angka dan tanda hubung.');
    const start = Math.max(0, Number(body.start)), end = Math.min(item.duration, Number(body.end));
    if (!(end - start >= 5)) throw fail('Potongan minimal 5 detik.');
    const lines = parseLyricsText(String(body.lyrics ?? ''));
    if (!lines.length || lines.some(l => l.time == null)) throw fail('Setiap baris lirik butuh timestamp [mm:ss.xx].');
    const inside = lines.filter(l => l.time >= start && l.time < end - 0.5);
    if (!inside.length) throw fail('Tidak ada lirik di dalam potongan.');
    if (lines.some((l,i) => l.time < 0 || (i && l.time <= lines[i-1].time))) throw fail('Timestamp tiap frasa harus berurutan dan berbeda.');
    const base = item.lyrics?.lines || [];
    const baseByKey = new Map(lineKeys(base).map((key,i) => [key,base[i]]));
    const keys = lineKeys(lines);
    const edits = body.edits ?? item.reviewEdits ?? {};
    const minutes = body.minutes ?? item.reviewMinutes ?? {};
    const review = { lines: [], minutes: {} };
    for (const category of ['timing','visual']) {
      const value = minutes[category];
      if (Number.isFinite(value) && value >= 0) review.minutes[category] = value;
    }
    for (const line of inside) {
      const i = lines.indexOf(line), key = keys[i];
      const result = reviewLine(line, Math.min(lines[i+1]?.time ?? end, end), baseByKey.get(key), edits[key] ?? {});
      if (result.words.length || result.shot || result.accent) review.lines.push(result);
    }
    item.reviewEdits = edits;
    item.reviewMinutes = review.minutes;
    const prior = item.song?.slug;
    item.status = 'creating'; item.error = null; item.phase = 'memeriksa';
    // Saved now, so a server restart mid-build shows an error instead of silently going back to "ready".
    this.persist(item);
    this.build(item, { title, artist, slug, start, end, lines, inside, review, overwrite: prior === slug })
      .catch(error => Object.assign(item, { status: 'error', error: error.message, phase: null }))
      .finally(() => this.persist(item));
    return item;
  }

  async build(item, { title, artist, slug, start, end, lines, inside, review, overwrite }) {
    const target = path.join(SONGS, slug);
    if (!overwrite && await stat(target).then(() => true, () => false)) throw new Error(`Lagu "${slug}" sudah ada. Pakai slug lain.`);
    const tmp = path.join(SONGS, `.tmp-${slug}-${item.id.slice(0, 8)}`);
    await rm(tmp, { recursive: true, force: true });
    await mkdir(tmp, { recursive: true });
    try {
      const track = path.join(WORK, item.id, 'track.m4a');
      item.phase = 'memotong audio';
      await run(this.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-ss', String(start), '-t', String(end - start), '-i', track,
        '-vn', '-ac', '2', '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '192k', '-af', 'afade=t=in:d=0.03', path.join(tmp, 'audio.mp3')]);
      // Minus a margin: ffprobe counts MP3 encoder padding that browsers drop when decoding.
      const duration = Math.floor((Number(await run(this.ffprobe, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path.join(tmp, 'audio.mp3')])) - 0.1) * 100) / 100;

      item.phase = 'menganalisis beat';
      const envelopes = await computeEnvelopes(track, start, duration, { ffmpeg: this.ffmpeg });
      await writeFile(path.join(tmp, 'envelopes.json'), JSON.stringify(envelopes));

      item.phase = this.ai?.key && this.ai?.url && this.ai?.model ? `AI menulis kode (${this.ai.model})` : 'AI tidak dikonfigurasi · memakai kode fallback';
      const code = await lyricsToCode(inside, this.ai, { title, artist });
      const after = i => lines.find(l => l.time > inside[i].time)?.time ?? start + duration;
      const nextTimes = inside.map((_, i) => Math.min(after(i), start + duration));
      const lineEnd = Math.min(start + duration - 0.3, inside.at(-1).time + 4.5, after(inside.length - 1) - 0.15);
      await writeFile(path.join(tmp, 'lyrics.txt'), toLyricsTxt({ title, lines: inside, rows: code.rows, sections: code.sections, direction: code.direction, start, lineEnd, nextTimes }));
      const stamp = t => { const c = Math.round(t * 100); return `${String(Math.floor(c / 6000)).padStart(2, '0')}:${String(Math.floor(c / 100) % 60).padStart(2, '0')}.${String(c % 100).padStart(2, '0')}`; };
      await writeFile(path.join(tmp, 'lyrics.lrc'), inside.map(l => `[${stamp(l.time)}] ${l.text}`).join('\n') + '\n');
      const song = {
        title, artist, audio: 'audio.mp3', start: Math.round(start * 100) / 100, duration, lyrics: 'lyrics.txt',
        source: { ...(item.source === 'local' ? { audio: 'local-upload' } : { youtube: item.url }), lyrics: item.lyrics?.source ?? 'manual', code: code.engine },
      };
      if (review.lines.length || Object.keys(review.minutes).length) {
        song.review = 'review.json';
        await writeFile(path.join(tmp, song.review), JSON.stringify(review, null, 2) + '\n');
      }
      await writeFile(path.join(tmp, 'song.json'), JSON.stringify(song, null, 2) + '\n');

      item.phase = 'memeriksa hasil';
      await loadSong(new URL(`file://${tmp}/`), { readText: url => readFile(fileURLToPath(url), 'utf8') });

      if (overwrite) {
        const old = tmp + '-previous';
        await rename(target, old);
        try { await rename(tmp, target); }
        catch (error) { await rename(old, target); throw error; }
        await rm(old, { recursive: true, force: true });
      } else {
        await rename(tmp, target);
      }
      Object.assign(item, { status: 'created', phase: null, song: { slug, title, code: code.engine, problems: code.problems.slice(0, 10) } });
    } catch (error) {
      await rm(tmp, { recursive: true, force: true });
      throw error;
    }
  }

  async sweep() {
    const now = Date.now();
    for (const [id, item] of this.items) {
      if (now - item.createdAt > TTL_MS && !['analyzing', 'creating', 'syncing'].includes(item.status)) {
        this.items.delete(id);
        await rm(path.join(WORK, id), { recursive: true, force: true });
      }
    }
    // Folders left by a restart.
    for (const name of await readdir(WORK).catch(() => [])) {
      if (this.items.has(name)) continue;
      const s = await stat(path.join(WORK, name)).catch(() => null);
      if (s && now - s.mtimeMs > TTL_MS) await rm(path.join(WORK, name), { recursive: true, force: true });
    }
  }
}
