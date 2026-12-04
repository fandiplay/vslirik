// LRCLIB (https://lrclib.net): community lyrics, synced (LRC) or plain. Plain lyrics get estimated stamps that
// the user tap-syncs on the review page.
const BASE = process.env.LRCLIB_URL || 'https://lrclib.net';

/** "【MV】 AITAKATTTA - JKT48 (Lirik Video) [Official]" → "AITAKATTTA JKT48". */
export function cleanTitle(title) {
  return String(title ?? '')
    .replace(/【[^】]*】|\[[^\]]*\]|\([^)]*\)|（[^）]*）|「|」|『|』/g, ' ')
    .replace(/\b(official|music|video|audio|lyrics?|lirik|mv|pv|m\/v|full|hd|4k|remaster(ed)?|ver\.?|version|dance)\b/gi, ' ')
    .replace(/[/|｜:：\-–—~〜]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** @returns {Promise<{id,track,artist,album,duration,synced:boolean,lyrics:string}[]>} */
export async function searchLyrics({ track = '', artist = '', q = '' }, { fetch = globalThis.fetch } = {}) {
  const params = new URLSearchParams();
  if (track) params.set('track_name', track);
  if (artist) params.set('artist_name', artist);
  if (!track && q) params.set('q', q);
  if (![...params].length) return [];
  const response = await fetch(`${BASE}/api/search?${params}`, {
    headers: { 'User-Agent': 'kinetic-studio/1.0' }, signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`LRCLIB menolak pencarian (${response.status})`);
  const results = await response.json();
  return results
    .filter(r => !r.instrumental && (r.syncedLyrics || r.plainLyrics))
    .slice(0, 12)
    .map(r => ({
      id: r.id, track: r.trackName, artist: r.artistName, album: r.albumName, duration: r.duration,
      synced: Boolean(r.syncedLyrics), lyrics: r.syncedLyrics || r.plainLyrics,
    }));
}

/** "[01:02.30] text" / "text" lines → [{time|null, text}]; drops empty lines and LRC tags like [ar:…]. */
export function parseLyricsText(text) {
  const out = [];
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const stamps = [...raw.matchAll(/\[(\d+):(\d+(?:[.,]\d+)?)\]/g)];
    const body = raw.replace(/\[[^\]]*\]/g, '').replace(/<\d+:\d+(?:\.\d+)?>/g, '').trim();
    if (!body) continue;
    if (!stamps.length) { out.push({ time: null, text: body }); continue; }
    for (const s of stamps) out.push({ time: Number(s[1]) * 60 + Number(s[2].replace(',', '.')), text: body });
  }
  const timed = out.filter(l => l.time != null);
  return timed.length ? timed.sort((a, b) => a.time - b.time) : out;
}
