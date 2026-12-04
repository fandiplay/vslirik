// All saved times use the source track's clock. Only the player subtracts the cut offset.
export const lyricWords = text => String(text).match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu) || [];
const key = text => text.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]/gu, '');

// Sequence alignment prevents a missed or repeated word from moving every later anchor.
export function matchWords(source, heard) {
  const scores = Array.from({ length: source.length + 1 }, () => new Uint16Array(heard.length + 1));
  for (let i = source.length - 1; i >= 0; i--) {
    for (let j = heard.length - 1; j >= 0; j--) {
      scores[i][j] = source[i] === heard[j] ? 1 + scores[i + 1][j + 1] : Math.max(scores[i + 1][j], scores[i][j + 1]);
    }
  }
  const pairs = [];
  let i = 0, j = 0;
  while (i < source.length && j < heard.length) {
    if (source[i] === heard[j]) pairs.push([i++, j++]);
    else if (scores[i + 1][j] > scores[i][j + 1]) i++;
    else j++;
  }
  return pairs;
}

export function wordTimeline(text, from, to, heard = []) {
  const words = lyricWords(text).map(text => ({ text }));
  const refs = heard.filter(w => Number.isFinite(w.start) && Number.isFinite(w.end) && w.end >= w.start && w.start >= from - 0.005 && w.start < to);
  for (const [i, j] of matchWords(words.map(w => key(w.text)), refs.map(w => key(w.text)))) {
    words[i] = { ...words[i], start: Math.max(from, refs[j].start), end: Math.min(to, refs[j].end), source: 'whisper' };
  }
  let cursor = from;
  for (let i = 0; i < words.length;) {
    const w = words[i];
    if (w.source) {
      w.end = Math.max(w.start, Math.min(w.end, words.slice(i + 1).find(next => next.source)?.start ?? to));
      cursor = w.end; i++; continue;
    }
    let j = i + 1;
    while (j < words.length && !words[j].source) j++;
    const step = Math.max(0, (words[j]?.start ?? to) - cursor) / (j - i);
    for (; i < j; i++) {
      Object.assign(words[i], { start: cursor, end: cursor + step, source: 'estimate' });
      cursor += step;
    }
  }
  return words;
}

// Map the displayed code in phrase order, including words inside identifiers and quoted strings.
export function timePhrase(lines, words, offset, end) {
  if (!words?.length || !lines.length) return;
  const contractions = new Map();
  for (const word of words) {
    const parts = word.text.split(/['’]/).filter(Boolean);
    if (parts.length > 1) contractions.set(key(word.text), parts.map(p => p.length));
  }
  const byLine = lines.map(line => {
    return line.tokens.flatMap(token => {
      const parts = token.text.match(/[\p{Lu}]?[\p{Ll}\p{M}\d]+|[\p{Lu}]+(?=[\p{Lu}][\p{Ll}]|\b)|[\p{L}\p{N}]+|[^\p{L}\p{N}]+/gu) || [];
      return parts.flatMap(text => {
        const lengths = contractions.get(key(text));
        if (!lengths || lengths.reduce((a,b) => a+b,0) !== text.length) return [{ ...token, text }];
        let start = 0;
        return lengths.map(length => {
          const part = text.slice(start,start+length);
          start += length;
          return { ...token, text:part };
        });
      });
    });
  });
  const pieces = byLine.flat();
  const letters = pieces.map((token, i) => ({ i, text: key(token.text) })).filter(p => p.text);
  const refs = words.flatMap(w => {
    const parts = w.text.split(/['’]/).filter(Boolean);
    return parts.map((text,i) => ({ text: key(text), start: w.start + (w.end-w.start)*i/parts.length, end: w.start + (w.end-w.start)*(i+1)/parts.length }));
  });
  const pairs = matchWords(letters.map(p => p.text), refs.map(w => w.text));
  if (!pairs.length) return;
  lines.forEach((line,i) => { line.tokens = byLine[i]; });
  const anchors = new Map(pairs.map(([i,j]) => [letters[i].i, refs[j]]));
  let cursor = Math.max(0, Math.min(pieces[0].t0, refs[0].start-offset));
  for (let i = 0; i < pieces.length;) {
    if (anchors.has(i)) {
      const w = anchors.get(i);
      const t0 = Math.min(end, Math.max(cursor,w.start-offset));
      const t1 = Math.min(end, Math.max(t0,w.end-offset));
      Object.assign(pieces[i++], { t0, t1 }); cursor = t1;
    } else {
      let j = i+1;
      while (j < pieces.length && !anchors.has(j)) j++;
      const until = Math.max(cursor, Math.min(end, anchors.has(j) ? anchors.get(j).start-offset : cursor+0.08));
      const step = (until-cursor)/(j-i);
      for (;i<j;i++) { Object.assign(pieces[i], { t0: cursor, t1: Math.min(end,cursor+step) }); cursor = pieces[i].t1; }
    }
  }
  for (const line of lines) {
    if (!line.autocomplete) continue;
    const token = line.tokens.find(t => t.snapIn);
    if (!token) continue;
    const ac = line.autocomplete;
    ac.tAccept = token.t0; ac.tOpen = Math.max(0,token.t0-0.59); ac.tSelect = (ac.tOpen+ac.tAccept)/2;
  }
}
