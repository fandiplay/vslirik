// 120 Hz audio envelopes + BPM/beat phase for the engine (kick_120hz, vocal_120hz, …). A dependency-free port
// of vscode-kinetic-typography/scripts/audio_envelopes.py: ffmpeg decodes, the analysis runs here.
import { spawn } from 'node:child_process';

const SR = 22050;
const FPS = 120;

function decode(file, start, duration, ffmpeg = 'ffmpeg') {
  return new Promise((resolve, reject) => {
    const args = ['-hide_banner', '-loglevel', 'error', '-ss', String(start), '-t', String(duration), '-i', file,
      '-ac', '1', '-ar', String(SR), '-f', 'f32le', 'pipe:1'];
    const child = spawn(ffmpeg, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const chunks = []; let err = '';
    child.stdout.on('data', c => chunks.push(c));
    child.stderr.on('data', c => { err += c; });
    child.on('error', reject);
    child.on('close', code => {
      if (code !== 0) return reject(new Error(`ffmpeg gagal membaca audio: ${err.trim().slice(-300)}`));
      const buf = Buffer.concat(chunks);
      resolve(new Float32Array(buf.buffer, buf.byteOffset, Math.floor(buf.length / 4)));
    });
  });
}

// RBJ biquad, applied forward and backward (zero phase, like scipy's sosfiltfilt).
function biquad(type, f0, q) {
  const w = 2 * Math.PI * f0 / SR, cos = Math.cos(w), alpha = Math.sin(w) / (2 * q);
  const b = type === 'low' ? [(1 - cos) / 2, 1 - cos, (1 - cos) / 2] : [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2];
  const a0 = 1 + alpha;
  return { b: b.map(v => v / a0), a: [-2 * cos / a0, (1 - alpha) / a0] };
}
function run(x, { b, a }) {
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = b[0] * x[i] + b[1] * x1 + b[2] * x2 - a[0] * y1 - a[1] * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
  }
  return y;
}
function filtfilt(x, sections) {
  let y = x;
  for (const s of sections) y = run(y, s);
  y.reverse();
  for (const s of sections) y = run(y, s);
  return y.reverse();
}
// 4th-order Butterworth = two biquads with these Qs.
const BW4 = [0.5412, 1.3066];
const lowpass = (x, f) => filtfilt(x, BW4.map(q => biquad('low', f, q)));
const highpass = (x, f) => filtfilt(x, BW4.map(q => biquad('high', f, q)));

function envelope(sig, frames, win = 0.03) {
  const sq = new Float64Array(sig.length + 1);
  for (let i = 0; i < sig.length; i++) sq[i + 1] = sq[i] + sig[i] * sig[i];
  const w = Math.floor(SR * win), hop = SR / FPS, out = new Float64Array(frames);
  for (let f = 0; f < frames; f++) {
    const c = Math.floor(f * hop), a = Math.max(0, c - (w >> 1)), b = Math.min(sig.length, c + (w >> 1));
    out[f] = b > a ? Math.sqrt((sq[b] - sq[a]) / (b - a)) : 0;
  }
  return out;
}
function percentile(v, p) {
  const s = Float64Array.from(v).sort();
  return s[Math.min(s.length - 1, Math.max(0, Math.round((p / 100) * (s.length - 1))))];
}
function norm(v, p = 98) {
  const m = percentile(v, p) + 1e-9;
  return Float64Array.from(v, x => Math.min(1, Math.max(0, x / m)));
}
function rise(v) {
  const out = new Float64Array(v.length);
  for (let i = 1; i < v.length; i++) out[i] = Math.max(0, Math.log(v[i] + 1e-4) - Math.log(v[i - 1] + 1e-4));
  return out;
}

/** @returns {Promise<object>} the envelopes.json content for [start, start+duration) of `file` */
export async function computeEnvelopes(file, start, duration, { ffmpeg } = {}) {
  const mono = await decode(file, start, duration, ffmpeg);
  const frames = Math.round(duration * FPS);
  const bass = lowpass(mono, 150);
  const rms = envelope(mono, frames);
  const voc = envelope(lowpass(highpass(mono, 300), 3400), frames);
  const onset = norm(rise(rms), 99.5);
  const k = norm(rise(envelope(bass, frames, 0.02)), 99.3);
  const kick = new Float64Array(frames);
  for (let i = 0, acc = 0; i < frames; i++) { acc = Math.max(k[i], acc * 0.93); kick[i] = acc; }

  // Tempo: autocorrelation of the onset curve over 60–160 BPM; phase: offset that collects the most onsets.
  const mean = onset.reduce((s, v) => s + v, 0) / frames;
  const o = Float64Array.from(onset, v => v - mean);
  let bestLag = 60, bestScore = -Infinity;
  for (let lag = Math.ceil(60 * FPS / 160); lag <= Math.floor(60 * FPS / 60); lag++) {
    let s = 0;
    for (let i = 0; i + lag < frames; i++) s += o[i] * o[i + lag];
    if (s > bestScore) { bestScore = s; bestLag = lag; }
  }
  const bpm = 60 * FPS / bestLag, beat = FPS * 60 / bpm;
  let phase = 0, phaseScore = -Infinity;
  for (let p = 0; p < beat; p++) {
    let s = 0;
    for (let j = 0; p + j * beat < frames - 1; j++) s += onset[Math.round(p + j * beat)];
    if (s > phaseScore) { phaseScore = s; phase = p; }
  }
  const r = a => Array.from(a, v => Math.round(v * 10000) / 10000);
  return {
    fps: FPS, duration, totalFrames: frames, bpm: Math.round(bpm * 100) / 100, beatPhase: Math.round(phase / FPS * 10000) / 10000,
    kick_120hz: r(kick), vocal_120hz: r(norm(voc)), rms_120hz: r(norm(rms)),
  };
}
