// Choreography for a song that has only data: song.json + lyrics.txt (the code-lyrics format, see
// lib.parseCodeLyrics). Rows type in at their timestamps, an empty line starts a new section, rows that only
// open/close a block (`try {`, `} catch {`, `}`) type quickly. Songs that need more can ship their own
// choreography.mjs.
//
// The camera follows the language of the hand-made Aitakatta cut: close on the code, a whip into every sung
// phrase that swings to the other side, a wide snap-out over instrumental gaps, dolly-zooms on the phrases that
// matter, and a pull-back over the whole file at the end. `@cue` lines (written by the AI, editable by hand)
// mark phrase starts and direct them: whip (default), zolly, wide, impact=0..1, ac=<function> (autocomplete).
// `@highlight <word>` and `@climax mm:ss.xx` direct the whole song.
import { timePhrase } from './word-timing.js';
import { BASE_PALETTE, parseCodeLyrics, toSeconds } from './lib.js';

const KEYWORD = /^(?:const|let|new|function|return|if|else|for|while|try|catch|finally|await|async)$/;
const STRUCTURAL = /^(?:[{}()[\];]|(?:\}\s*)?(?:try|catch|else|finally)?\s*\{|\}\s*catch\s*(?:\([^)]*\))?\s*\{|\}\s*else\s*\{|\}\)?;?)$/;
const MAX_ROW_SECONDS = 4.5;
const BREAK_SECONDS = 3.5;      // a gap this long between phrases is an instrumental break → wide shot

function slugToFile(text) {
  return String(text).toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-') || 'lagu';
}

function random(seed) {
  let s = seed >>> 0 || 1;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function paintRow(row, start, end, accent, { hero, palette, ac }) {
  const parts = row.code.match(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[A-Za-z_$][\w$]*| +|=>|./g) || [];
  const weights = parts.map(part => part.trim() ? part.length : 0.25);
  const kinds = parts.map((text, index) => {
    const next = parts.slice(index + 1).find(part => part.trim());
    if (/^["']/.test(text)) return accent;
    if (KEYWORD.test(text)) return 'kw';
    if (/^[A-Z]/.test(text)) return 'strGold';
    if (/^[A-Za-z_$]/.test(text)) return next === '(' ? 'fn' : 'obj';
    if (/[{}]/.test(text)) return 'brGold';
    if (/[()[\]]/.test(text)) return 'brViolet';
    return 'punct';
  });
  // Autocomplete: type up to the function, the suggestion pops, the name snaps in, the rest types after.
  const acIndex = ac && end - start >= 1.6 ? parts.findIndex((p, i) => p === ac && kinds[i] === 'fn') : -1;
  const times = new Array(parts.length);
  const spread = (from, to, t0, t1) => {
    const total = weights.slice(from, to).reduce((a, b) => a + b, 0) || 1;
    let cursor = t0;
    for (let i = from; i < to; i++) { const next = cursor + (t1 - t0) * weights[i] / total; times[i] = [cursor, next]; cursor = next; }
  };
  let autocomplete;
  if (acIndex >= 0) {
    const before = weights.slice(0, acIndex).reduce((a, b) => a + b, 0), total = weights.reduce((a, b) => a + b, 0);
    const tOpen = start + Math.min(0.6, (end - start - 1.2) * before / total);
    spread(0, acIndex, start, tOpen);
    const tAccept = tOpen + 0.59;
    times[acIndex] = [tAccept, tAccept + 0.27];
    spread(acIndex + 1, parts.length, tAccept + 0.27, end);
    const col = parts.slice(0, acIndex).join('').length;
    autocomplete = { tOpen, tSelect: tOpen + 0.31, tAccept, anchorChar: col + 4, items: [{ kind: '', label: ac, sig: '', color: palette[accent] || palette.strGold }] };
  } else spread(0, parts.length, start, end);

  const tokens = parts.map((text, i) => ({
    text, color: kinds[i], t0: times[i][0], t1: times[i][1],
    hero: i === acIndex ? 1 : kinds[i] === accent ? (hero ? 1.3 : 1.15) : kinds[i] === 'fn' ? 0.9 : 0,
    ...(i === acIndex ? { snapIn: true } : {}),
  }));
  return { indent: row.indent, reflection: true, cursorColor: palette[accent], tokens, ...(autocomplete ? { autocomplete } : {}) };
}

export async function defaultChoreography({ song, load, envelope }) {
  const { directives, rows, end: lastStamp } = parseCodeLyrics(await load(song.lyrics || 'lyrics.txt'));
  const start = song.start ?? (directives.start ? toSeconds(directives.start) : 0);
  const duration = Number(song.duration);
  if (!(duration > 0)) throw new Error('song.json: duration wajib diisi (detik).');
  const hold = Number(song.hold ?? directives.jeda ?? 0);

  const review = song.review ? JSON.parse(await load(song.review)) : {};
  const reviewed = new Map((review.lines || []).map(line => [Math.round(line.time * 100), line]));
  const timed = rows.map(row => row.blank ? row : { ...row, t: row.time - start });
  const starts = timed.filter(row => !row.blank).map(row => row.t);
  const finalEnd = Math.min(duration, lastStamp != null ? lastStamp - start : duration - hold - 0.5);
  const climaxT = directives.climax ? toSeconds(directives.climax) - start : null;

  const name = slugToFile(song.title);
  // Editor tabs are narrow: whole words up to 12 characters, so two tabs never overlap (the export keeps the full name).
  let tab = '';
  for (const w of name.split('-')) { if (!tab) tab = w.slice(0, 12); else if ((tab + '-' + w).length <= 12) tab += '-' + w; else break; }
  const seed = [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 100000;
  const PALETTE = { ...BASE_PALETTE, ...song.palette };

  // Phrases: rows with a @cue, or (no cues at all) a lyric row at least a second after the previous phrase.
  const hasCues = timed.some(row => row.cue);
  const LINES = [], phrases = [];
  let currentReview;
  const groups = [];
  let section = 0, rowInSection = 0, accentStep = 0;
  for (const row of timed) {
    if (row.blank) { LINES.push({ blank: true, indent: 0, tokens: [] }); section++; rowInSection = 0; continue; }
    const structural = STRUCTURAL.test(row.code);
    const onset = hasCues ? Boolean(row.cue) : !structural && (!phrases.length || row.t - phrases.at(-1).t >= 1);
    if (onset) {
      currentReview = reviewed.get(Math.round(row.time * 100));
      if (currentReview?.shot) row.cue = { ...row.cue, shot: currentReview.shot };
      groups.push({ review: currentReview, lines: [], start: row.t });
    }
    const next = starts.find(t => t > row.t + 1e-6) ?? finalEnd;
    const end = structural ? Math.min(row.t + 0.2, next) : row.t + Math.max(0.3, Math.min(next - row.t - 0.15, MAX_ROW_SECONDS));
    if (onset) { phrases.push({ t: row.t, end, cue: row.cue || {}, section, opens: rowInSection === 0 }); accentStep++; }
    else if (phrases.length) phrases.at(-1).end = Math.max(phrases.at(-1).end, end);
    rowInSection++;

    const hero = onset && phrases.at(-1)?.opens && section > 0;
    const accent = ['strGold', 'strGreen', 'teal'][accentStep % 3];
    const line = structural ? { indent: row.indent, tokens: paintRow(row, row.t, end, 'strGold', { palette: PALETTE }).tokens }
      : paintRow(row, row.t, end, accent, { hero, palette: PALETTE, ac: onset ? row.cue?.ac : null });
    LINES.push(line);
    groups.at(-1)?.lines.push(line);
  }
  groups.forEach(({ review, lines }, i) => {
    if (!review) return;
    timePhrase(lines, review.words, start, Math.min(duration, groups[i + 1]?.start ?? duration));
    if (review.words?.length) {
      phrases[i].end = Math.min(groups[i+1]?.start ?? duration, Math.max(phrases[i].end, review.words.at(-1).end-start));
    }
    if (review.accent) for (const line of lines) for (const token of line.tokens) {
      if (token.text.toLowerCase().replace(/["']/g, '') === review.accent.toLowerCase()) {
        token.hero = 1.5; token.color = 'strGold';
      }
    }
  });
  LINES.forEach((line, i) => { line.num = String(i + 1).padStart(2, '0'); });
  const climax = climaxT != null ? phrases.reduce((best, p) => Math.abs(p.t - climaxT) < Math.abs(best.t - climaxT) ? p : best, phrases[0]) : null;
  if (climax) {
    const before = phrases[phrases.indexOf(climax) - 1];
    climax.cue = { ...climax.cue, impact: Math.max(0.85, climax.cue.impact || 0) };
    const manualShot = reviewed.get(Math.round((climax.t + start) * 100))?.shot;
    if (!manualShot && before?.cue.shot !== 'zolly') climax.cue.shot = climax.cue.shot === 'wide' ? 'wide' : 'zolly';
  }

  // Camera.
  const rand = random(seed);
  const jitter = (a, b) => a + (b - a) * rand();
  const shot = (t, dist, yaw, pitch, roll, curve = 'float', opts = {}) =>
    ({ t, dist, yaw, pitch, roll, fov: 41, trackX: 0.76, panBiasX: 0, panBiasY: 0, curve, ...opts });
  const CAMERA_SHOTS = [shot(0, 510, 0.30, 0.02, 0.055, 'float', { fov: 43, trackX: 0.6, panBiasX: 10, panBiasY: 10 })];
  const add = (s, gap = 0.45) => { if (s.t > CAMERA_SHOTS.at(-1).t + gap && s.t < duration - 0.6) CAMERA_SHOTS.push(s); };
  let side = -1, afterZolly = false;
  phrases.forEach((p, k) => {
    const next = phrases[k + 1];
    const settleBy = next ? next.t - 0.85 : Math.min(duration - 1, p.end + 1);
    const fov = afterZolly ? 46 : 41; afterZolly = false;
    side = -side;
    if (k === 0) {
      add(shot(Math.max(0.6, p.t - 0.45), 285, -0.24 * side, 0.06, -0.04 * side, 'snapOut'));
    } else {
      const prev = phrases[k - 1];
      if (p.t - prev.end > BREAK_SECONDS) {
        // Instrumental break: snap out wide, drift back in, land the phrase at mid distance.
        add(shot(prev.end + 0.4, 520, -0.17 * side, 0.12, -0.02 * side, 'snapOut', { trackX: 0.4, panBiasY: -15 }));
        add(shot(p.t - 0.25, 390, -0.26 * side, 0.08, -0.045 * side, 'float', { trackX: 0.62 }));
        add(shot(p.t + 1, 385, -0.22 * side, 0.1, -0.035 * side, 'float', { trackX: 0.62 }));
        if (p.cue.shot === 'zolly' || p.cue.impact >= 0.7) {
          add(shot(Math.min(p.t + 3.2, settleBy), 255, -0.12 * side, 0.06, -0.025 * side, 'zolly', { fov: 38 }));
          afterZolly = true;
        }
        return;
      }
      if (p.cue.shot === 'wide') {
        add(shot(p.t - 0.4, 405, 0.18 * side, 0.12, 0.03 * side, 'float', { trackX: 0.52 }));
        add(shot(p.t + 0.8, 385, 0.1 * side, 0.05, 0.015 * side, 'snapOut', { trackX: 0.6 }));
        // The dolly-zoom needs room to read; on a short phrase the snap-out just settles close.
        if (settleBy - (p.t + 0.8) >= 1.4) { add(shot(Math.min(p.t + 2.3, settleBy), 250, -0.18 * side, 0.07, -0.03 * side, 'zolly', { fov: 45 })); afterZolly = true; }
        else add(shot(settleBy, 275, -0.18 * side, 0.07, -0.03 * side, 'float'));
        return;
      }
      add(shot(p.t - 0.35, jitter(285, 320), jitter(0.1, 0.22) * side, jitter(0.06, 0.08) * (k % 2 ? 1 : -1), 0.025 * side, 'whip', { fov }));
    }
    const settle = Math.min(p.t + jitter(1, 1.5), settleBy);
    if (p.cue.shot === 'zolly' && (next ? next.t - 0.35 : duration) - settle >= 1.4) {
      add(shot(settle, 245, -0.24 * side, 0.06, -0.035 * side, 'zolly', { fov: 39 }));
      afterZolly = true;
    } else {
      add(shot(settle, jitter(250, 290), -jitter(0.24, 0.3) * side, jitter(0.06, 0.08) * (k % 2 ? -1 : 1), -0.045 * side, 'float'));
    }
  });
  const pullBack = Math.max(CAMERA_SHOTS.at(-1).t + 0.6, Math.min(duration - 1.2, finalEnd + hold + 0.5));
  CAMERA_SHOTS.push(shot(Math.min(pullBack, duration - 0.3), 920, 0.15, 0.12, 0.025, 'float', { fov: 46, trackX: 0.2, panBiasX: 135, panBiasY: 32 }));
  CAMERA_SHOTS.push(shot(duration, 1220, 0.21, 0.08, 0.025, 'float', { fov: 46, trackX: 0.2, panBiasX: 135, panBiasY: 32 }));

  // Effects.
  const cued = phrases.filter(p => p.cue.impact > 0);
  const IMPACT_TIMES = (cued.length ? cued.map(p => ({ t: p.t, s: Math.min(1, p.cue.impact) }))
    : phrases.filter(p => p.opens && p.section > 0).map(p => ({ t: p.t, s: 0.65 })));
  // At least 0.6 s, also when the cut starts right on the first sung line (a window of length 0 divides by zero).
  const RACK_FOCUS_WINDOWS = [{ t0: 0, t1: Math.max(0.6, Math.min(1.1, phrases[0]?.t ?? 1)), shift: 40, mode: 'intro' }];
  phrases.forEach((p, k) => { if (k && p.t - phrases[k - 1].end > BREAK_SECONDS) RACK_FOCUS_WINDOWS.push({ t0: phrases[k - 1].end + 0.3, t1: phrases[k - 1].end + 1.3, shift: 25 }); });
  RACK_FOCUS_WINDOWS.push({ t0: Math.max(0, Math.min(pullBack - 0.5, duration - 3)), t1: duration, shift: 28, mode: 'outro' });

  const highlight = String(directives.highlight || '').toLowerCase();
  const META = {
    title: `${tab}.ts`, brandTab: `${tab}.live.ts`, author: String(song.title || 'STUDIO').toUpperCase(),
    artist: song.artist || '', exportName: name, fnName: 'play',
    width: 1080, height: 1920, fps: 120, duration, totalFrames: Math.round(duration * 120),
    bpm: envelope?.bpm ?? 120, beatPhase: envelope?.beatPhase ?? 0,
    lyricOnly: true, scrollKeepRow: 13, seed,
    blurAmount: 1.35, monitorFx: 1, darkFx: 0.65, darkDesat: 0, camBold: 1.12, errorTimes: [], accentCol: '#20bfff',
    fileIcon: 'TS', langLabel: 'TypeScript', tabIconCol: '#3178c6', tab2IconCol: '#bb7aff',
    ...(highlight && LINES.some(l => l.tokens?.some(t => t.text.toLowerCase().includes(highlight)))
      ? { highlightWord: highlight, highlightAt: climax?.t ?? phrases.find(p => p.cue.impact)?.t ?? 0 } : {}),
    ...(climax ? { moodShift: [climax.t - 0.6, climax.t + 3], flareWindow: [climax.t + 0.2, climax.t + 1, climax.t + 2.5, climax.t + 3.3] } : {}),
    ...song.meta,
  };

  return {
    META, PALETTE, LINES, CAMERA_SHOTS, IMPACT_TIMES, RACK_FOCUS_WINDOWS,
    PHRASE_ONSETS: phrases.map(p => p.t),
    EXPLORER_FILES: [
      { indent: 1, icon: '▾', iconCol: '#9ca3af', name: 'src', col: '#cbd5e1' },
      { indent: 2, icon: 'TS', iconCol: '#3178c6', name: META.title, col: '#f0f6fc', active: true, git: 'M' },
      { indent: 2, icon: 'TS', iconCol: '#bb7aff', name: META.brandTab, col: '#9ca3af' },
      { indent: 1, icon: '♫', iconCol: '#25cde8', name: song.audio || 'audio.mp3', col: '#8b949e' },
    ],
    TERMINAL_LOGS: [], ERROR_GLITCH_WINDOWS: [], FLYOVER_TRANSITIONS: [],
  };
}
