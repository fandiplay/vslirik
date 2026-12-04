import { lyricWords, wordTimeline } from './word-timing.js';

export function lineKeys(lines) {
  const counts = new Map();
  return lines.map(line => {
    const text = line.text.trim();
    const occurrence = counts.get(text) || 0;
    counts.set(text, occurrence + 1);
    return JSON.stringify([text, occurrence]);
  });
}

// Overrides store word onsets relative to the reviewed phrase, so shifting a phrase keeps its rhythm.
export function reviewLine(line, end, base, edit = {}) {
  const labels = lyricWords(line.text);
  let words = [];
  if (base?.words?.length && base.words.length === labels.length) {
    const shift = line.time - base.time;
    words = base.words.map(w => ({ ...w, start: w.start + shift, end: w.end + shift }));
  } else if (edit.accent || Object.keys(edit.onsets || {}).length) words = wordTimeline(line.text, line.time, Math.min(end, line.time+4.5));
  const limit = Math.max(end, line.time);
  let cursor = limit;
  for (let i = words.length - 1; i >= 0; i--) {
    const w = words[i], onset = edit.onsets?.[i];
    if (Number.isFinite(onset)) { w.start = line.time + onset; w.source = 'manual'; }
    w.start = Math.max(line.time, Math.min(cursor, w.start));
    w.end = Math.min(cursor, Math.max(w.start, w.end));
    cursor = w.start;
  }
  return { ...line, words, shot: ['whip','wide','zolly'].includes(edit.shot) ? edit.shot : undefined,
    accent: labels.includes(edit.accent) ? edit.accent : undefined };
}
