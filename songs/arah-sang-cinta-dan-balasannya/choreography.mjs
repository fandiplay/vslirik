// Arah Sang Cinta dan Balasannya: rows come from lyric-code.mjs (one entry per LRC phrase), timing from
// lyrics.lrc shifted to the cut, camera placed procedurally per section.
import { LYRIC_CODE } from './lyric-code.mjs';

export default async function choreograph({ song, lib, load, envelope }) {
const lyrics = await load('lyrics.lrc');
const offset = song.start;
const duration = song.duration;
const META = {
  title: 'arah-sang-cinta.ts', brandTab: 'balasannya.ts',
  author: 'ARAH SANG CINTA DAN BALASANNYA', artist: 'JKT48',
  exportName: 'arah-sang-cinta-dan-balasannya', fnName: 'ajarkanlah',
  width: 1080, height: 1920, fps: 120, duration,
  totalFrames: Math.round(duration * 120), bpm: envelope.bpm, beatPhase: envelope.beatPhase,
  lyricOnly: true, scrollKeepRow: 12, seed: 1901, blurAmount: 1.2, monitorFx: 1,
  darkFx: 0.65, darkDesat: 0, camBold: 1.08,
  errorTimes: [], accentCol: '#79d3ff',
};
const PALETTE = { ...lib.BASE_PALETTE, strGold: '#ffe263', strGreen: '#64f0be', fn: '#79d3ff', kw: '#cf9fff' };
const EXPLORER_FILES = [
  { indent: 1, icon: 'TS', iconCol: '#3178c6', name: META.title, col: '#f0f6fc', active: true },
  { indent: 1, icon: 'TS', iconCol: '#bb7aff', name: META.brandTab, col: '#9ca3af' },
];
const TERMINAL_LOGS = [];
const ERROR_GLITCH_WINDOWS = [];
const FLYOVER_TRANSITIONS = [];

const cues = lyrics.trimEnd().split(/\r?\n/).map(line => {
  const [, minutes, seconds, text] = /^\[(\d+):(\d+\.\d{2})\]\s*(.*)$/.exec(line);
  return { time: Math.round((Number(minutes) * 60 + Number(seconds) - offset) * 100) / 100, text };
});
const sectionStart = /^(Sebenarnya bukanlah|Arah sang cinta|Saat ku bertanya|Walau semua|Level cintaku)/;
const openCatch = /^Padahal kupikir/;
const openIf = /^(Kalau rambut|Apakah dia tak berminat|Apakah mulai menyapanya)/;

const keyword = /^(?:function|return|if|try|catch)$/;
const impact = /^(Arah sang cinta|Level cintaku)/;
const structuralRow = /^(?:try \{|\} catch \{|\})$/;

function paintRow(code, start, end, accent, reflection) {
  const indent = code.length - code.trimStart().length;
  const parts = code.trimStart().match(/"(?:[^"\\]|\\.)*"|[A-Za-z_$][\w$]*| +|./g);
  const weights = parts.map(part => part.trim() ? part.length : 0.25);
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let cursor = start;
  const tokens = parts.map((text, index) => {
    let color = 'punct';
    if (text.startsWith('"')) color = accent;
    else if (keyword.test(text)) color = 'kw';
    else if (/^[A-Z]/.test(text)) color = 'strGold';
    else if (parts[index + 1] === '(') color = reflection ? accent : 'fn';
    else if (/^[a-z]/.test(text)) color = 'obj';
    else if (/[(){}]/.test(text)) color = text === '{' || text === '}' ? 'brGold' : 'brViolet';
    const t0 = cursor;
    cursor += (end - start) * weights[index] / total;
    return { text, color, t0, t1: cursor, hero: color === accent ? 1.05 : 0 };
  });
  return { indent, reflection, tokens };
}

const lines = [];
for (const [index, { time, text }] of cues.entries()) {
  if (!text || sectionStart.test(text)) lines.push({ blank: true, indent: 0, tokens: [] });
  if (!text) continue;

  const code = LYRIC_CODE[text];
  if (!code || code.some(row => row.length > 41)) {
    throw new Error(`Kode lirik belum cocok: ${text}`);
  }

  const end = time + Math.min(cues[index + 1].time - time - 0.2, 4);
  const reflection = impact.test(text) || text.startsWith('Dan mencontek');
  const accent = reflection ? 'strGold' : index % 3 === 1 ? 'strGreen' : 'teal';
  const weights = code.map(row => structuralRow.test(row) ? 0 : row.trim().length);
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const syntaxDuration = 0.2;
  const bodyDuration = end - time - code.filter(row => structuralRow.test(row)).length * syntaxDuration;
  let start = time;
  for (const [i, row] of code.entries()) {
    const finish = start + (weights[i] ? bodyDuration * weights[i] / total : syntaxDuration);
    lines.push(paintRow(row, start, finish, accent, reflection));
    start = finish;
  }
}
const LINES = lines.map((line, i) => ({ ...line, num: String(i + 1).padStart(2, '0') }));

const shot = (t, dist, yaw, pitch, roll, curve = 'float', extra = {}) =>
  ({ t, yaw, pitch, roll, curve, fov: 46, panBiasX: 0, panBiasY: 0, ...extra, dist: dist + 345, trackX: 0.18 });

const CAMERA_SHOTS = [
  shot(0, 790, 0.22, 0.07, 0.03, 'float', { trackX: 0.35 }),
  shot(2.7, 365, -0.19, 0.06, -0.025, 'snapOut'),
];
let section = 0;
for (const { time, text } of cues) {
  if (!text || sectionStart.test(text)) {
    const side = section++ % 2 ? 1 : -1;
    CAMERA_SHOTS.push(shot(time - 0.24, text ? 430 : 650, side * 0.23, 0.07, side * 0.035, 'whip', { trackX: 0.52 }));
    if (text) CAMERA_SHOTS.push(shot(time + 1.9, 315, side * 0.16, -0.04, side * 0.02, 'zolly'));
  } else if (openIf.test(text) || openCatch.test(text) || text.startsWith('Dan mencontek')) {
    CAMERA_SHOTS.push(shot(time + 0.5, 350, 0.22, 0.05, 0.028, 'float'));
  }
}
CAMERA_SHOTS.push(shot(duration, 1070, 0.16, 0.08, 0.025, 'float', { trackX: 0.3 }));
const IMPACT_TIMES = cues.filter(cue => impact.test(cue.text)).map(cue => ({ t: cue.time, s: 0.6 }));
const RACK_FOCUS_WINDOWS = [
  { t0: 0, t1: 1.65, shift: 38, mode: 'intro' },
  { t0: duration - 2.6, t1: duration, shift: 30, mode: 'outro' },
];
return { META, PALETTE, EXPLORER_FILES, TERMINAL_LOGS, ERROR_GLITCH_WINDOWS, FLYOVER_TRANSITIONS, LINES, CAMERA_SHOTS, IMPACT_TIMES, RACK_FOCUS_WINDOWS };
}
