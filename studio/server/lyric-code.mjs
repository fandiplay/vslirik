// Lyric lines → code rows, then → the studio's lyrics.txt. The AI writes the code; every answer is checked
// (one entry per line, short rows, balanced blocks, words taken from the lyric) and lines it gets wrong fall
// back to a plain converter, so a song is always produced.

export const MAX_ROW = 40;
const KEYWORDS = new Set(['if', 'else', 'try', 'catch', 'finally', 'return', 'function', 'const', 'let', 'await', 'async', 'new', 'while', 'for', 'of', 'in', 'true', 'false', 'null', 'this']);
const STRUCTURAL = /^(?:\}|\}\s*catch\s*\{|try\s*\{|\}\s*else\s*\{|\);?|\}\);?)$/;

const words = text => String(text).normalize('NFKC').toLowerCase().match(/\p{L}[\p{L}\p{N}]*/gu) ?? [];
const camel = list => list.map((w, i) => i ? w[0].toUpperCase() + w.slice(1) : w).join('');
const ident = w => /^[a-z_$]/.test(w) ? w : `_${w}`;

/** Words used in a code row: identifiers split on camelCase, plus words inside strings. */
function codeWords(row) {
  return (row.match(/[\p{L}][\p{L}\p{N}]*/gu) ?? [])
    .flatMap(t => t.split(/(?=[A-Z])/))
    .map(t => t.toLowerCase())
    .filter(t => !KEYWORDS.has(t));
}

/** Plain converter: "Tak pandai ungkapkan" → tak.pandai("ungkapkan"); */
export function plainCode(text) {
  const w = words(text).map(x => x.replace(/[^\p{L}\p{N}]/gu, '')).filter(Boolean);
  if (!w.length) return ['// ...'];
  if (w.length === 1) return [`${ident(w[0])}();`];
  const last = w.at(-1);
  let rows = [`${w.slice(0, -1).map(ident).join('.')}("${last}");`];
  if (rows[0].length > MAX_ROW) {
    const half = Math.ceil(w.length / 2);
    const head = `${w.slice(0, half).map(ident).join('.')}`;
    const tail = w.slice(half);
    rows = [head.length > MAX_ROW ? camel(w.slice(0, half)).slice(0, MAX_ROW - 2) + '()' : head,
      `  .${tail.length > 1 ? `${camel(tail.slice(0, -1))}("${tail.at(-1)}")` : `${ident(tail[0])}()`};`];
    rows = rows.map(r => r.length > MAX_ROW ? r.slice(0, MAX_ROW - 3) + '");' : r);
  }
  return rows;
}

/**
 * Checks the AI's rows for every line. Returns {rows: string[][], sections: boolean[], problems: string[]};
 * lines with a problem get the plain converter's rows.
 */
export function checkCode(lines, answer) {
  const byIndex = new Map();
  for (const item of Array.isArray(answer?.lines) ? answer.lines : []) {
    if (Number.isInteger(item?.i) && Array.isArray(item.code)) byIndex.set(item.i, item);
  }
  const problems = [], rows = [], sections = [];
  let depth = 0;
  lines.forEach((line, i) => {
    const item = byIndex.get(i);
    let code = item?.code?.map(r => String(r).replace(/\t/g, '  ').replace(/\s+$/, '')).filter(r => r.trim());
    let problem = null;
    if (!code?.length) problem = 'tidak ada kode';
    else if (code.length > 4) problem = 'lebih dari 4 baris kode';
    else if (code.some(r => r.length > MAX_ROW)) problem = `baris lebih dari ${MAX_ROW} karakter`;
    else if (code.some(r => /[`\\]|\/\*|<\/?script/i.test(r))) problem = 'karakter tidak diizinkan';
    else {
      const allowed = new Set([...words(line.text), ...words(line.text.replace(/['’]/g, ''))]);
      const used = code.flatMap(codeWords);
      const foreign = used.filter(w => !allowed.has(w));
      if (foreign.length) problem = `kata di luar lirik: ${foreign.slice(0, 3).join(', ')}`;
    }
    let d = depth;
    if (!problem) {
      for (const r of code) d += (r.match(/\{/g)?.length ?? 0) - (r.match(/\}/g)?.length ?? 0);
      if (d < 0) problem = 'kurung kurawal ditutup sebelum dibuka';
    }
    if (problem) {
      problems.push(`baris ${i} ("${line.text}"): ${problem}`);
      // Keep any open block valid: the plain rows go inside it.
      code = plainCode(line.text).map(r => '  '.repeat(depth) + r);
      code = code.map(r => r.length > MAX_ROW ? r.trimStart() : r);
      d = depth;
    }
    depth = d;
    rows.push(code);
    sections.push(Boolean(item?.section) && i > 0);
  });
  // Close what is still open after the last line.
  if (depth > 0) rows[rows.length - 1] = [...rows.at(-1), ...Array.from({ length: depth }, (_, k) => '  '.repeat(depth - k - 1) + '}')];
  return { rows, sections, problems };
}

const SYSTEM = `Kamu adalah penulis sekaligus sutradara video kinetic typography bergaya editor VS Code: lirik lagu diketik sebagai kode di monitor 3D melengkung, kamera sinematik bergerak mengikuti vokal.
Untuk setiap baris lirik kamu menulis kodenya DAN mengarahkan kameranya.

## 1. Kode
- Tiap baris lirik jadi 1–3 baris kode bergaya JavaScript/TypeScript yang enak dibaca sambil lagu diputar.
- Pakai HANYA kata dari baris lirik itu sendiri (boleh digabung camelCase, diubah huruf besar/kecil, tanda baca dibuang). Jangan menambah kata, nama, atau cerita baru. Kata kunci sintaks (if, try, catch, return, function, const, await, new) dan tanda baca boleh.
- Pertahankan bahasa sumber untuk setiap kata, termasuk pronomina. Misalnya, “you can be” boleh menjadi you.canBe(), dan “do it” menjadi doIt() tanpa menambah subjek. Jangan menerjemahkan lirik.
- Bentuk mengikuti makna: pemanggilan berantai untuk aksi (aku.ingin.bertemu();), argumen string untuk kata yang dinyanyikan paling kuat (kamu.berharga("lebih dari siapa pun");), if (...) { ... } untuk syarat/pengakuan, try { ... } catch { ... } untuk penolakan atau risiko. Jangan setiap baris memakai blok; 2–4 blok dalam satu lagu sudah cukup.
- Blok boleh mencakup beberapa baris lirik, tapi harus seimbang: isi blok diberi indent 2 spasi, dan "}" penutup ditaruh di baris kode sendiri.
- Kata paling emosional dari baris itu taruh di dalam string "..." — string diberi warna aksen dan menyala.
- Tiap baris kode paling panjang ${MAX_ROW} karakter termasuk indent. Lirik panjang dipecah: baris kedua diawali indent 2 spasi, mis. "  .terusBerlari();".
- Baris lirik yang sama persis (refrain) harus mendapat kode yang sama.
- Tandai "section": true pada baris pertama tiap bagian baru (verse, pre-chorus, chorus, bridge).
- Jangan memakai komentar, backtick, atau backslash.

## 2. Arahan kamera dan efek (per baris lirik)
Kamera default sudah dekat ke kode dan "whip" (sapuan cepat ke sisi lain) di awal setiap baris; jeda instrumental otomatis jadi shot lebar. Tugasmu memberi aksen supaya video punya dinamika, bukan seragam:
- "shot": "whip" (default, baris biasa), "zolly" (dolly-zoom ala Vertigo: kamera mendekat sambil lensa melebar — untuk baris paling emosional, pengakuan, atau puncak reff), "wide" (kamera mundur dulu lalu menyerbu masuk — untuk build-up pre-chorus tepat sebelum reff meledak, atau baris pembuka bagian besar).
- "impact": 0.5–1 bila baris itu jatuh tepat di ketukan besar (awal reff, drop, kata yang diteriakkan). Kosongkan untuk baris biasa.
- "ac": nama fungsi dari kode baris itu (persis seperti tertulis sebelum "(") yang muncul lewat popup autocomplete — untuk kata kunci yang "dipilih" dengan sengaja. Paling banyak 2 kali per lagu, pada baris yang cukup panjang dinyanyikan.
Takaran: zolly paling banyak 1 dari 4 baris, wide 1–2 kali per lagu, impact di awal tiap reff dan puncaknya. Variasikan; jangan dua zolly berturut-turut.

Untuk seluruh lagu:
- "highlight": satu kata lirik yang jadi inti lagu dan muncul berulang di kode (mis. "suka"); semua kemunculannya disorot seperti VS Code.
- "climax": nomor i baris puncak lagu (biasanya baris pertama reff terakhir/terkuat) — di situ warna bergeser hangat dan cahaya membesar.

## Contoh gaya (Aitakatta — JKT48)
Lirik: "Tak pandai ungkapkan" / "Dalam kata-kata" / "Kamu berharga lebih dari siapa pun" / "Walau kau tolak," / "tak akan kusesali" / "Kalau ku suka, kan kukatakan suka"
{"highlight":"suka","climax":5,"lines":[
 {"i":0,"section":false,"code":["tak.pandai(\"ungkapkan\");"]},
 {"i":1,"section":false,"code":["dalam.kataKata();"]},
 {"i":2,"section":true,"code":["kamu.berharga(\"lebih dari siapa pun\");"],"impact":0.7,"ac":"berharga"},
 {"i":3,"section":true,"code":["try {","  \"Walau kau tolak,\";"]},
 {"i":4,"section":false,"code":["} catch {","  \"tak akan kusesali\";","}"],"shot":"zolly"},
 {"i":5,"section":true,"code":["if (ku.suka) {","  kan.kukatakan(\"suka\");","}"],"shot":"wide","impact":0.9}
]}

Jawab HANYA JSON: {"highlight":"...","climax":0,"lines":[{"i":0,"section":false,"code":["baris kode", "..."],"shot":"whip","impact":0.8,"ac":"namaFungsi"}, ...]} dengan satu entri untuk setiap i. "shot", "impact", "ac" boleh dihilangkan bila default.`;

/**
 * The AI's directions, checked: per line {shot?, impact?, ac?} (ac must name a function the line's code calls),
 * plus a highlight word that appears in the code and a climax line. Overused effects are thinned out.
 */
export function checkDirection(lines, answer, rows) {
  const byIndex = new Map((Array.isArray(answer?.lines) ? answer.lines : []).filter(l => Number.isInteger(l?.i)).map(l => [l.i, l]));
  const cues = lines.map(() => ({}));
  let zollies = 0, wides = 0, acs = 0, lastZolly = -9;
  lines.forEach((_, i) => {
    const item = byIndex.get(i) || {}, cue = cues[i];
    if (item.shot === 'zolly' && zollies < Math.ceil(lines.length / 4) && i - lastZolly > 1) { cue.shot = 'zolly'; zollies++; lastZolly = i; }
    else if (item.shot === 'wide' && wides < 2 && i > 0) { cue.shot = 'wide'; wides++; }
    const impact = Number(item.impact);
    if (impact > 0) cue.impact = Math.round(Math.min(1, Math.max(0.4, impact)) * 100) / 100;
    if (typeof item.ac === 'string' && acs < 2 && /^[A-Za-z_$][\w$]*$/.test(item.ac) && rows[i].some(r => new RegExp(`(^|[^\\w$])${item.ac.replace('$', '\\$')}\\(`).test(r))) { cue.ac = item.ac; acs++; }
  });
  const impacts = cues.filter(c => c.impact);
  if (impacts.length > Math.ceil(lines.length / 3)) impacts.sort((a, b) => a.impact - b.impact).slice(0, impacts.length - Math.ceil(lines.length / 3)).forEach(c => delete c.impact);
  const word = typeof answer?.highlight === 'string' ? answer.highlight.trim().toLowerCase() : '';
  const highlight = /^\p{L}+$/u.test(word) && rows.flat().some(r => r.toLowerCase().includes(word)) ? word : null;
  const climax = Number.isInteger(answer?.climax) && answer.climax >= 0 && answer.climax < lines.length ? answer.climax : null;
  return { cues, highlight, climax };
}

function extractJson(text) {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced ? fenced[1] : text;
  const start = body.indexOf('{'), end = body.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('AI tidak mengirim JSON');
  return JSON.parse(body.slice(start, end + 1));
}

/** Reads an OpenAI-compatible chat completion, plain JSON or an SSE stream (some routers always stream). */
async function readCompletion(response) {
  const raw = await response.text();
  if (!response.ok) {
    let message = raw.slice(0, 300);
    try { message = JSON.parse(raw).error?.message ?? message; } catch (_) {}
    throw new Error(`AI menolak permintaan (${response.status}): ${message}`);
  }
  if (raw.trimStart().startsWith('data:')) {
    let text = '';
    for (const line of raw.split('\n')) {
      const data = line.replace(/^data:\s*/, '').trim();
      if (!line.startsWith('data:') || !data || data === '[DONE]') continue;
      try { text += JSON.parse(data).choices?.[0]?.delta?.content ?? ''; } catch (_) {}
    }
    return text;
  }
  const json = JSON.parse(raw);
  if (json.error) throw new Error(`AI: ${json.error.message ?? 'gagal'}`);
  return json.choices?.[0]?.message?.content ?? '';
}

async function ask(ai, messages) {
  const response = await (ai.fetch ?? fetch)(`${ai.url.replace(/\/$/, '').replace(/\/chat\/completions$/i, '')}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ai.key}` },
    body: JSON.stringify({ model: ai.model, stream: false, max_tokens: 8000, temperature: 0.6, messages }),
    signal: AbortSignal.timeout(ai.timeoutMs ?? 180000),
  });
  return readCompletion(response);
}

/** Guesses the real song title and artist from messy video metadata (typos, "Lirik Video", channel names). */
export async function guessSong(ai, { title, channel, heard }) {
  if (!ai?.key) return null;
  const text = await ask(ai, [
    { role: 'system', content: 'Kamu mengenali lagu dari metadata video YouTube. Jawab HANYA JSON {"track":"judul lagu asli","artist":"nama artis"}; kosongkan bila tidak yakin. Perbaiki salah ketik.' },
    { role: 'user', content: `Judul video: ${title}\nChannel: ${channel ?? ''}${heard?.length ? `\nPotongan lirik yang terdengar (bisa salah dengar):\n${heard.slice(0, 8).join('\n')}` : ''}` },
  ]);
  const json = extractJson(text);
  const clean = v => typeof v === 'string' ? v.trim().slice(0, 120) : '';
  return clean(json.track) ? { track: clean(json.track), artist: clean(json.artist) } : null;
}

/**
 * @param {{text:string}[]} lines
 * @param {{url:string,key:string,model:string}|null} ai  null → plain converter only
 * @returns {Promise<{rows:string[][], sections:boolean[], engine:string, problems:string[]}>}
 */
export async function lyricsToCode(lines, ai, { title = '', artist = '' } = {}) {
  if (!ai?.key || !ai?.url || !ai?.model) {
    const missing = [!ai?.url && 'LYRIC_AI_URL', !ai?.key && 'LYRIC_AI_KEY', !ai?.model && 'LYRIC_AI_MODEL'].filter(Boolean);
    const r = checkCode(lines, { lines: [] });
    return { ...r, sections: lines.map(() => false), engine: 'plain', problems: [`AI belum dikonfigurasi: ${missing.join(', ')}. Isi variabel ini di .env lalu restart server.`], direction: checkDirection(lines, null, r.rows) };
  }
  const list = lines.map((l, i) => ({ i, lirik: l.text }));
  const messages = [
    { role: 'system', content: SYSTEM },
    { role: 'user', content: `Lagu: ${title}${artist ? ` — ${artist}` : ''}\n\nBaris lirik:\n${JSON.stringify(list, null, 1)}` },
  ];
  let answer = null, problems = ['AI belum dipanggil'];
  for (let attempt = 0; attempt < 2; attempt++) {
    let text;
    try { text = await ask(ai, messages); } catch (error) { if (attempt) break; problems = [error.message]; continue; }
    try { answer = extractJson(text); } catch (error) { problems = [error.message]; messages.push({ role: 'assistant', content: text.slice(0, 4000) }, { role: 'user', content: 'Jawabanmu bukan JSON yang valid. Kirim ulang JSON lengkap saja.' }); continue; }
    const checked = checkCode(lines, answer);
    if (!checked.problems.length || attempt) return { ...checked, engine: ai.model, direction: checkDirection(lines, answer, checked.rows) };
    problems = checked.problems;
    messages.push({ role: 'assistant', content: text.slice(0, 12000) },
      { role: 'user', content: `Perbaiki masalah ini lalu kirim ulang JSON lengkap untuk semua baris:\n- ${problems.slice(0, 15).join('\n- ')}` });
  }
  const checked = checkCode(lines, answer);
  return { ...checked, engine: answer ? ai.model : 'plain', problems: checked.problems.length ? checked.problems : problems, direction: checkDirection(lines, answer, checked.rows) };
}

const STAMP = s => {
  const c = Math.round(s * 100);
  return `${String(Math.floor(c / 6000)).padStart(2, '0')}:${String(Math.floor(c / 100) % 60).padStart(2, '0')}.${String(c % 100).padStart(2, '0')}`;
};

/**
 * Writes lyrics.txt. `lines` carry their time in the track; rows of one lyric line share its time span
 * (structural rows such as "}" type quickly).
 * @param {{time:number,text:string}[]} lines  lines inside the cut, ascending
 * @param {number} lineEnd  time the last line ends (track time)
 */
export function toLyricsTxt({ title, lines, rows, sections, start, lineEnd, nextTimes, direction }) {
  const out = [`# ${title} — lirik-kode; dibuat otomatis, boleh diedit.`,
    '# @cue di atas baris = awal frasa: whip (default) | zolly | wide, impact=0..1, ac=<fungsi> (popup autocomplete).',
    `@start ${STAMP(start)}`];
  if (direction?.highlight) out.push(`@highlight ${direction.highlight}`);
  if (direction?.climax != null && lines[direction.climax]) out.push(`@climax ${STAMP(lines[direction.climax].time)}`);
  out.push('');
  lines.forEach((line, i) => {
    if (sections[i] && out.at(-1) !== '') out.push('');
    const cue = direction?.cues?.[i] || {};
    out.push(['@cue', cue.shot, cue.impact != null && `impact=${cue.impact}`, cue.ac && `ac=${cue.ac}`].filter(Boolean).join(' '));
    const end = Math.min(nextTimes[i] - 0.15, line.time + 4.5);
    const span = Math.max(0.4, end - line.time);
    const code = rows[i];
    const quick = code.map(r => STRUCTURAL.test(r.trim()));
    const weight = code.map((r, k) => quick[k] ? 0 : r.trim().length);
    const total = weight.reduce((a, b) => a + b, 0) || 1;
    const body = Math.max(0.2, span - quick.filter(Boolean).length * 0.2);
    let t = line.time;
    code.forEach((r, k) => {
      out.push(`[${STAMP(t)}] ${r}`);
      t += quick[k] ? 0.2 : body * weight[k] / total;
    });
  });
  out.push(`[${STAMP(lineEnd)}]`);
  return out.join('\n') + '\n';
}
