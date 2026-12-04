// Kinetic studio server: one player for every song in songs/<slug>/.
//   /                          index.html (daftar lagu)
//   /studio/player.html?song=  player
//   /api/songs                 daftar lagu (JSON)
//   /songs/<slug>/<file>       data lagu: song.json, lyrics, envelopes, choreography, audio
//   /studio/new.html           "Lagu baru" dari link YouTube; API di /api/imports (butuh STUDIO_TOKEN)
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

try { process.loadEnvFile(path.join(__dirname, '.env')); } catch (_) { /* .env opsional */ }
const STUDIO_TOKEN = process.env.STUDIO_TOKEN || '';
let importsPromise = null;
function imports() {
  importsPromise ??= import('./studio/server/manual-imports.mjs').then(({ ManualImports }) => new ManualImports({
    clipper: { url: process.env.CLIPPER_URL, token: process.env.CLIPPER_TOKEN },
    ai: process.env.LYRIC_AI_KEY ? { url: process.env.LYRIC_AI_URL, key: process.env.LYRIC_AI_KEY, model: process.env.LYRIC_AI_MODEL } : null,
    stt: process.env.WHISPER_URL ? { url: process.env.WHISPER_URL, model: process.env.WHISPER_MODEL || 'large-v3-turbo', key: process.env.WHISPER_KEY } : null,
  }));
  return importsPromise;
}

const ROOT = __dirname;
const SONGS = path.join(ROOT, 'songs');
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.lrc': 'text/plain; charset=utf-8',
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.png': 'image/png', '.jpg': 'image/jpeg',
};
const SONG_FILE = /^[A-Za-z0-9][\w-]*\.(?:json|txt|lrc|mjs|mp3|m4a)$/;

const files = new Map([
  ['/', 'index.html'],
  ['/index.html', 'index.html'],
  ['/studio/player.html', 'studio/player.html'],
  ['/studio/studio.bundle.js', 'studio/studio.bundle.js'],
  ['/studio/new.html', 'studio/new.html'],
  ['/studio/review.js', 'studio/review.js'],
  ['/studio/word-timing.js', 'studio/word-timing.js'],
  ['/studio/new.js', 'studio/new.js'],
  ['/studio/irengcloud.css', 'studio/irengcloud.css'],
  ['/browser-render/encoder.min.js', 'browser-render/encoder.min.js'],
  // Alamat lama tetap jalan.
  ['/aitakatta.txt', 'songs/aitakatta/lyrics.txt'],
  ['/aitakatta-cut.mp3', 'songs/aitakatta/audio.mp3'],
  ['/arah-studio/lyrics.lrc', 'songs/arah-sang-cinta-dan-balasannya/lyrics.lrc'],
  ['/arah-studio/arah-cut.mp3', 'songs/arah-sang-cinta-dan-balasannya/audio.mp3'],
]);
const redirects = new Map([
  ['/aitakatta.html', 'aitakatta'],
  ['/aitakatta-studio/index.html', 'aitakatta'],
  ['/arahsangcintadanbalasannya.html', 'arah-sang-cinta-dan-balasannya'],
]);

function resolve(pathname) {
  if (files.has(pathname)) return files.get(pathname);
  const song = /^\/songs\/([^/]+)\/([^/]+)$/.exec(pathname);
  if (song && SLUG.test(song[1]) && SONG_FILE.test(song[2])) return `songs/${song[1]}/${song[2]}`;
  if (/^\/aitakatta-studio\/previews\/(?:final\/)?[a-zA-Z0-9_-]+\.(?:png|jpg|json|html)$/.test(pathname)) return pathname.slice(1);
  return null;
}

function listSongs() {
  let slugs = [];
  try { slugs = fs.readdirSync(SONGS, { withFileTypes: true }).filter(d => d.isDirectory() && SLUG.test(d.name)).map(d => d.name); } catch (_) {}
  const songs = [];
  for (const slug of slugs.sort()) {
    try {
      const song = JSON.parse(fs.readFileSync(path.join(SONGS, slug, 'song.json'), 'utf8'));
      songs.push({ slug, title: song.title || slug, artist: song.artist || '', duration: song.duration ?? null });
    } catch (_) { /* folder tanpa song.json yang valid tidak ditampilkan */ }
  }
  return songs;
}

function sendJson(res, status, body) {
  const data = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': MIME['.json'], 'Content-Length': Buffer.byteLength(data), 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(data);
}

function authorized(req) {
  if (STUDIO_TOKEN.length < 16) return false;
  const got = Buffer.from((req.headers.authorization || '').replace(/^Bearer\s+/i, ''));
  const want = Buffer.from(STUDIO_TOKEN);
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

function readJson(req, limit = 256 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > limit) { reject(Object.assign(new Error('Permintaan terlalu besar'), { status: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch (_) { reject(Object.assign(new Error('JSON tidak valid'), { status: 400 })); } });
    req.on('error', reject);
  });
}

// /api/imports…: POST butuh token; GET satu import cukup dengan id-nya (UUID acak).
async function handleImports(req, res, url) {
  if (url.pathname === '/api/imports/local') {
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'Metode tidak didukung' });
    if (!authorized(req)) return sendJson(res, 401, { error: STUDIO_TOKEN.length < 16 ? 'STUDIO_TOKEN belum diatur in .env server' : 'Token studio salah' });
    const body = await readJson(req, 112 * 1024 * 1024);
    if (typeof body.data !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(body.data)) return sendJson(res, 400, { error: 'Data audio tidak valid.' });
    const manager = await imports();
    const item = await manager.startLocal({ filename: body.filename, buffer: Buffer.from(body.data, 'base64') });
    return sendJson(res, 201, manager.view(item));
  }
  const parts = url.pathname.split('/').slice(3); // ['', 'api', 'imports', id?, action?]
  const [id, action] = parts;
  if (id && !/^[0-9a-f-]{36}$/.test(id)) return sendJson(res, 404, { error: 'Import tidak ditemukan' });
  if (req.method === 'GET' && action === 'audio') {
    const manager = await imports();
    const file = await manager.audioPath(id);
    return sendFile(req, res, path.relative(ROOT, file));
  }
  if (req.method === 'GET' && id && !action) {
    const manager = await imports();
    return sendJson(res, 200, manager.view(await manager.get(id)));
  }
  if (req.method === 'GET' && !id && url.searchParams.has('check')) return sendJson(res, authorized(req) ? 200 : 401, { ok: authorized(req) });
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Metode tidak didukung' });
  if (!authorized(req)) return sendJson(res, 401, { error: STUDIO_TOKEN.length < 16 ? 'STUDIO_TOKEN belum diatur di .env server' : 'Token studio salah' });
  const body = await readJson(req);
  const manager = await imports();
  if (!id) return sendJson(res, 202, manager.view(manager.start(body.url)));
  if (action === 'lrclib') return sendJson(res, 200, { results: await manager.searchLrclib(id, { track: body.track, artist: body.artist, q: body.q }) });
  if (action === 'lyrics') return sendJson(res, 200, manager.view(await manager.setLyrics(id, body)));
  if (action === 'whisper') return sendJson(res, 202, manager.view(await manager.whisperSync(id, body)));
  if (action === 'song') return sendJson(res, 202, manager.view(await manager.createSong(id, body)));
  return sendJson(res, 404, { error: 'Tidak ditemukan' });
}

function sendFile(req, res, relative) {
  const filename = path.join(ROOT, relative);
  fs.stat(filename, (error, stat) => {
    if (error || !stat.isFile()) { res.writeHead(404); res.end('Not found'); return; }
    const headers = {
      'Content-Type': MIME[path.extname(filename)] || 'application/octet-stream', 'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
    };
    let start = 0, end = stat.size - 1, status = 200;
    if (req.headers.range) {
      const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
      if (range && (range[1] || range[2])) {
        start = range[1] ? Number(range[1]) : Math.max(0, stat.size - Number(range[2]));
        end = range[1] && range[2] ? Math.min(end, Number(range[2])) : end;
      } else start = stat.size;
      if (start > end || start >= stat.size) {
        res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` }); res.end(); return;
      }
      status = 206;
      headers['Content-Range'] = `bytes ${start}-${end}/${stat.size}`;
    }
    headers['Content-Length'] = end - start + 1;
    res.writeHead(status, headers);
    if (req.method === 'HEAD') { res.end(); return; }
    const stream = fs.createReadStream(filename, { start, end });
    stream.on('error', () => res.destroy());
    res.on('close', () => stream.destroy());
    stream.pipe(res);
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const { pathname } = url;
  if (pathname === '/api/imports' || pathname.startsWith('/api/imports/')) {
    handleImports(req, res, url).catch(error => {
      if (!res.headersSent) sendJson(res, error.status || 500, { error: error.message || 'Gagal' });
      if (!error.status) console.error(error);
    });
    return;
  }
  if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405, { Allow: 'GET, HEAD' }); res.end(); return; }
  if (pathname === '/api/songs') { sendJson(res, 200, { songs: listSongs() }); return; }
  if (redirects.has(pathname)) {
    url.searchParams.set('song', redirects.get(pathname));
    res.writeHead(302, { Location: `/studio/player.html?${url.searchParams}` }); res.end(); return;
  }
  const relative = resolve(pathname);
  if (!relative) { res.writeHead(404); res.end('Not found'); return; }
  sendFile(req, res, relative);
});

const port = Number(process.env.PORT || 8790);
server.listen(port, '0.0.0.0', () => console.log(`Kinetic studio listening on port ${port}`));
const stop = () => { server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 3000).unref(); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
