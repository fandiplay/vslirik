// Helpers shared by the player and every song's choreography (passed to it as `ctx.lib`, so a song module
// needs no imports from the studio).

/** The studio's base syntax palette; songs override single colours. */
export const BASE_PALETTE = {
  kw: '#bb7aff', fn: '#20bfff', obj: '#ef932d', strGold: '#ffe13c', strGreen: '#18ed86', teal: '#25cde8', orange: '#f29730',
  danger: '#ff3b6c', white: '#e6edf3', punct: '#8584ff', brGold: '#ffe13c', brViolet: '#bb7aff', brCyan: '#20bfff',
  comment: '#9bc5ec', backing: '#c07cff', gutter: '#424b60', gutterAct: '#97a8c2',
};

/** One coloured token typed between t0 and t1 (seconds from the start of the cut). */
export const tok = (text, color, t0, t1, opts = {}) => ({ text, color, t0, t1, ...opts });

/** "02:02.80", "2:02,8" or "122.8" → seconds. */
export function toSeconds(value) {
  return String(value).trim().replace(',', '.').split(':').reduce((sum, part) => sum * 60 + Number(part), 0);
}

/** Seconds → "mm:ss.xx". */
export function stamp(seconds) {
  const c = Math.round(seconds * 100);
  return `${String(Math.floor(c / 6000)).padStart(2, '0')}:${String(Math.floor(c / 100) % 60).padStart(2, '0')}.${String(c % 100).padStart(2, '0')}`;
}

/** Plain LRC → [{time, text}] in song time, sorted. Empty-text stamps are kept (they end a phrase). */
export function parseLrc(text) {
  const out = [];
  for (const raw of String(text).split(/\r?\n/)) {
    const m = /^\[(\d+:\d+(?:[.,]\d+)?)\]\s*(.*)$/.exec(raw.trim());
    if (m) out.push({ time: toSeconds(m[1]), text: m[2].trim() });
  }
  return out.sort((a, b) => a.time - b.time);
}

/**
 * The studio's code-lyrics format (songs/<slug>/lyrics.txt):
 *
 *   # comment
 *   @start 01:59.80          directives: @name value
 *   [02:02.80] tak.pandai("ungkapkan");
 *   [02:07.84]   indented.row();       spaces after the stamp are the row's indent
 *                                      an empty line is a section break
 *   [03:10.70]                         a stamp without code marks where the last row ends
 *
 * Returns {directives, rows:[{time, code, indent} | {blank:true}], end}. Times are song time.
 */
/**
 * "@cue zolly impact=0.8 ac=berharga" → {shot:'zolly', impact:0.8, ac:'berharga'}. A cue marks the row below it
 * as the start of a sung phrase; its words direct the camera (whip, zolly, wide) and effects for that phrase.
 */
export function parseCue(text) {
  const cue = {};
  for (const part of String(text).trim().split(/\s+/).filter(Boolean)) {
    const [key, value] = part.split('=');
    if (value === undefined) { if (/^(whip|zolly|wide|close)$/.test(key)) cue.shot = key; else cue[key] = true; }
    else cue[key] = Number.isFinite(Number(value)) ? Number(value) : value;
  }
  return cue;
}

export function parseCodeLyrics(text) {
  const directives = {}, rows = [];
  let end = null, cue = null;
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.replace(/\s+$/, '');
    if (line.trimStart().startsWith('#')) continue;
    const directive = /^@([\w-]+)\s*(.*)$/.exec(line.trim());
    if (directive && directive[1] === 'cue') { cue = parseCue(directive[2]); continue; }
    if (directive) { directives[directive[1]] = directive[2].trim(); continue; }
    if (!line.trim()) { if (rows.length && !rows.at(-1).blank) rows.push({ blank: true }); continue; }
    const m = /^\[(\d+:\d+(?:[.,]\d+)?)\] ?(.*)$/.exec(line);
    if (!m) throw new Error(`Baris lirik tanpa timestamp: ${line}`);
    if (!m[2].trim()) { end = toSeconds(m[1]); continue; }
    const code = m[2];
    rows.push({ time: toSeconds(m[1]), code: code.trim(), indent: code.length - code.trimStart().length, ...(cue ? { cue } : {}) });
    cue = null;
  }
  while (rows.at(-1)?.blank) rows.pop();
  return { directives, rows, end };
}
