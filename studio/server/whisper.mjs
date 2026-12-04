// Whisper over an OpenAI-compatible /audio/transcriptions endpoint (the local faster-whisper server clipper uses),
// only for the part of the track the user cuts: short chunks hear quiet vocals better than one long pass.
import { spawn } from 'node:child_process';

const CHUNK = 60, OVERLAP = 5;

function toMp3(file, start, duration, ffmpeg) {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-ss', String(start), '-t', String(duration), '-i', file,
      '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'libmp3lame', '-b:a', '48k', '-f', 'mp3', 'pipe:1'], { stdio: ['ignore', 'pipe', 'pipe'] });
    const chunks = []; let err = '';
    child.stdout.on('data', c => chunks.push(c));
    child.stderr.on('data', c => { err += c; });
    child.on('error', reject);
    child.on('close', code => code === 0 ? resolve(Buffer.concat(chunks)) : reject(new Error(`ffmpeg: ${err.trim().slice(-200)}`)));
  });
}

/** Language hint from the lyrics' script; Latin script is left to Whisper (it tells Indonesian from English). */
export function languageOf(text) {
  if (/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text)) return 'ja';
  if (/\p{Script=Hangul}/u.test(text)) return 'ko';
  if (/\p{Script=Han}/u.test(text)) return 'zh';
  return null;
}

/**
 * Words heard in [start, end) of `file`, absolute times.
 * @param {{url:string, model:string, key?:string}} stt
 */
export async function transcribeRange(file, start, end, stt, { ffmpeg = 'ffmpeg', language = null, onProgress = () => {} } = {}) {
  const words = [];
  const count = Math.max(1, Math.ceil((end - start) / CHUNK));
  for (let i = 0; i < count; i++) {
    const c0 = start + i * CHUNK, c1 = Math.min(end, c0 + CHUNK);
    const from = Math.max(start, c0 - OVERLAP), to = Math.min(end, c1 + OVERLAP);
    const form = new FormData();
    form.set('file', new Blob([await toMp3(file, from, to - from, ffmpeg)], { type: 'audio/mpeg' }), 'chunk.mp3');
    form.set('model', stt.model);
    form.set('response_format', 'verbose_json');
    form.set('timestamp_granularities[]', 'word');
    form.set('temperature', '0');
    if (language) form.set('language', language);
    const res = await fetch(`${stt.url.replace(/\/+$/, '')}/audio/transcriptions`, {
      method: 'POST', body: form, headers: stt.key ? { Authorization: `Bearer ${stt.key}` } : {}, signal: AbortSignal.timeout(5 * 60_000),
    });
    const raw = await res.text();
    if (!res.ok) throw new Error(`Whisper menolak (${res.status}): ${raw.slice(0, 200)}`);
    const body = JSON.parse(raw);
    for (const w of body.words ?? []) {
      const s = Number(w.start) + from, e = Number(w.end) + from, text = String(w.word ?? '').trim();
      // Each chunk owns its own span; the overlap only gives words at the edges their context.
      if (text && Number.isFinite(s) && s >= c0 && s < c1) words.push({ start: s, end: e, text });
    }
    onProgress((i + 1) / count);
  }
  return words.sort((a, b) => a.start - b.start);
}
