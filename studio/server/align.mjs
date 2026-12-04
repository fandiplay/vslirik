import { wordTimeline } from '../word-timing.js';
// Puts lyric lines on the timeline of the downloaded track, using what Whisper heard in it ("Sync pakai Whisper").
// Each line is matched by shared 3-letter pieces, and the chosen matches must run forward through the song,
// which also tells repeated choruses apart.

const normalize = s => String(s ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/**
 * @param {{time:number|null,text:string}[]} lines
 * @param {{start:number,end:number,text:string}[]} words  reference, absolute times in the track
 * @returns {{lines:{time:number,text:string,matched:boolean}[], matched:number, total:number}}
 */
export function alignLyrics(lines, words) {
  if (!words.length) return { lines: lines.map(l => ({ time: l.time ?? 0, text: l.text, matched: false })), matched: 0, total: lines.length };
  // Reference as one letter stream; every letter remembers its word, so a line starts on a word, not mid-word.
  const chars = [], wordOf = [], firstOf = [], lengthOf = [];
  words.forEach((w, wi) => {
    const n = normalize(w.text);
    firstOf[wi] = chars.length; lengthOf[wi] = n.length;
    for (let i = 0; i < n.length; i++) { chars.push(n[i]); wordOf.push(wi); }
  });
  const startTime = pos => {
    pos = Math.min(Math.max(0, pos), chars.length - 1);
    let wi = wordOf[pos];
    if (pos - firstOf[wi] > lengthOf[wi] / 2 && wi + 1 < words.length) wi++;
    return words[wi].start;
  };
  const stream = chars.join('');
  const index = new Map();
  for (let i = 0; i + 3 <= stream.length; i++) {
    const g = stream.slice(i, i + 3);
    (index.get(g) ?? index.set(g, []).get(g)).push(i);
  }

  // Candidates per line: where in the reference the line would start, scored by how many of its pieces agree.
  const BUCKET = 6;
  const candidates = lines.map(line => {
    const n = normalize(line.text);
    const votes = new Map(); // bucket → exact implied starts
    for (let k = 0; k + 3 <= n.length; k++) {
      const seen = new Set();
      for (const pos of index.get(n.slice(k, k + 3)) ?? []) {
        const b = Math.round((pos - k) / BUCKET);
        if (seen.has(b)) continue;
        seen.add(b);
        (votes.get(b) ?? votes.set(b, []).get(b)).push(pos - k);
      }
    }
    const pieces = Math.max(1, n.length - 2);
    return [...votes.values()].map(starts => {
      starts.sort((a, b) => a - b);
      return { pos: Math.max(0, starts[starts.length >> 1]), score: starts.length / pieces };
    })
      .filter(c => c.score >= 0.34).sort((a, b) => b.score - a.score).slice(0, 80);
  });

  // Best forward-running choice of candidates (a line may stay unmatched).
  const L = lines.length;
  // A line is sung after most of the previous one: its start must lie past ~60% of that line's letters.
  const span = lines.map(line => Math.floor(normalize(line.text).length * 0.6));
  const letters = [0];
  for (const line of lines) letters.push(letters.at(-1) + normalize(line.text).length);
  const best = candidates.map(cs => cs.map(() => ({ total: -Infinity, prev: null })));
  let top = { total: 0, at: null };
  for (let i = 0; i < L; i++) {
    candidates[i].forEach((c, ci) => {
      let total = c.score, prev = null;
      for (let j = 0; j < i; j++) {
        candidates[j].forEach((p, pj) => {
          if (p.pos + Math.max(1, span[j]) > c.pos) return;
          // Tie-breaker for repetitive lines (a chorus of one word matches at many shifts): the reference has no
          // silence in it, so the letters between two lines should be about the letters of the lines in between.
          const expected = letters[i] - letters[j];
          const off = Math.min(1, Math.abs(c.pos - p.pos - expected) / Math.max(8, expected));
          const value = best[j][pj].total + c.score - 0.15 * off;
          if (value > total) { total = value; prev = [j, pj]; }
        });
      }
      best[i][ci] = { total, prev };
      if (total > top.total) top = { total, at: [i, ci] };
    });
  }
  const chosen = new Array(L).fill(null);
  for (let at = top.at; at; at = best[at[0]][at[1]].prev) chosen[at[0]] = candidates[at[0]][at[1]];

  // Times: matched lines from the reference. The rest keep their own time, shifted like the nearest matched
  // lines (median of up to three, so one bad match cannot drag them), or are spread between matched neighbours.
  const result = lines.map((line, i) => ({ text: line.text, time: chosen[i] ? startTime(chosen[i].pos) : null, matched: !!chosen[i] }));
  const matchedIdx = result.map((r, i) => r.matched ? i : -1).filter(i => i >= 0);
  const median = list => [...list].sort((a, b) => a - b)[list.length >> 1];
  for (let i = 0; i < L; i++) {
    if (result[i].matched) continue;
    const prev = matchedIdx.filter(j => j < i).at(-1), next = matchedIdx.find(j => j > i);
    if (lines[i].time != null && prev != null && next != null && lines[next].time > lines[prev].time) {
      const f = (lines[i].time - lines[prev].time) / (lines[next].time - lines[prev].time);
      result[i].time = result[prev].time + (result[next].time - result[prev].time) * Math.min(1, Math.max(0, f));
    } else if (lines[i].time != null && matchedIdx.length) {
      const near = [...matchedIdx].sort((a, b) => Math.abs(a - i) - Math.abs(b - i)).slice(0, 3).filter(j => lines[j].time != null);
      result[i].time = lines[i].time + (near.length ? median(near.map(j => result[j].time - lines[j].time)) : 0);
    } else if (lines[i].time != null) {
      result[i].time = lines[i].time;
    } else if (prev != null && next != null) {
      result[i].time = result[prev].time + (result[next].time - result[prev].time) * (i - prev) / (next - prev);
    } else if (prev != null) {
      result[i].time = result[prev].time + 3.5 * (i - prev);
    } else if (next != null) {
      result[i].time = result[next].time - 3.5 * (next - i);
    } else {
      result[i].time = 3.5 * i;
    }
  }
  // Keep the order strictly increasing, never before 0, and give a guessed line room after the line before it
  // (about 0.1 s per letter of that line: LRC files often stamp two lines 0.2 s apart).
  for (let i = 0; i < L; i++) {
    result[i].time = Math.max(0, result[i].time);
    if (!i) continue;
    const room = result[i].matched ? 0.3 : Math.min(4, Math.max(0.5, normalize(lines[i - 1].text).length * 0.1));
    if (result[i].time < result[i - 1].time + room) {
      const nextMatched = result.slice(i + 1).find(r => r.matched);
      const limit = nextMatched ? nextMatched.time - 0.3 : Infinity;
      result[i].time = Math.min(result[i - 1].time + room, Math.max(result[i - 1].time + 0.3, limit));
    }
  }
  for (const r of result) r.time = Math.round(r.time * 100) / 100;
  for (let i = 0; i < result.length; i++) {
    const line = result[i];
    const end = Math.min(result[i + 1]?.time ?? Infinity, words.at(-1).end, line.time + (line.matched ? 12 : 4.5));
    if (end > line.time) line.words = wordTimeline(line.text, line.time, end, line.matched ? words : []);
  }
  return { lines: result, matched: matchedIdx.length, total: L };
}
