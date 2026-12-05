import { lineKeys, reviewLine } from './review.js';
import { wordTimeline } from './word-timing.js';
// "Lagu baru": drives /api/imports. The current import id lives in the URL hash, so a reload resumes it.
(() => {
  const $ = id => document.getElementById(id);
  const TOKEN_KEY = 'kineticStudioToken';
  let token = localStorage.getItem(TOKEN_KEY) || '';
  let item = null, poll = 0, slugEdited = false, lastLyricsKey = '';
  let sync = null, phraseIndex = 0, loop = null, draftId;
  let draft = { edits: {}, minutes: {} };
  const saveDraft = () => {
    if (draftId) localStorage.setItem('studio-review-' + draftId, JSON.stringify(draft));
  };
  function loadDraft() {
    if (draftId === item.id) return;
    draftId = item.id;
    try { draft = JSON.parse(localStorage.getItem('studio-review-' + draftId)) || { edits: {}, minutes: {} }; }
    catch { draft = { edits: {}, minutes: {} }; }
    draft.edits = { ...item.reviewEdits, ...draft.edits };
    draft.minutes = { ...item.reviewMinutes, ...draft.minutes };
    $('timingMinutes').value = draft.minutes.timing ?? '';
    $('visualMinutes').value = draft.minutes.visual ?? '';
  }
  const BUSY = ['queued', 'analyzing', 'creating', 'syncing'];

  const stamp = s => {
    const c = Math.round(Math.max(0, s) * 100);
    return `${String(Math.floor(c / 6000)).padStart(2, '0')}:${String(Math.floor(c / 100) % 60).padStart(2, '0')}.${String(c % 100).padStart(2, '0')}`;
  };
  const seconds = v => {
    const parts = String(v).trim().replace(',', '.').split(':').map(Number);
    return parts.some(Number.isNaN) ? NaN : parts.reduce((s, p) => s * 60 + p, 0);
  };
  const slugify = t => String(t).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
  const show = (id, on = true) => { $(id).hidden = !on; };
  const err = (id, message) => { $(id).textContent = message || ''; show(id, Boolean(message)); };

  async function api(path, body) {
    const res = await fetch(`../api/imports${path}`, body === undefined ? { headers: { Authorization: `Bearer ${token}` } } : {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && body !== undefined) { askToken('Token ditolak server.'); }
    if (!res.ok) throw new Error(data.error || `Gagal (${res.status})`);
    return data;
  }

  function askToken(message) {
    show('tokenBox'); err('tokenError', message);
  }
  $('tokenSave').onclick = async () => {
    token = $('tokenInput').value.trim();
    const res = await fetch('../api/imports?check=1', { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) return err('tokenError', 'Token salah.');
    localStorage.setItem(TOKEN_KEY, token); show('tokenBox', false); err('tokenError');
  };

  $('localForm').onsubmit = async e => {
    e.preventDefault(); err('localError');
    if (!token) return askToken('Masukkan token dulu.');
    const file = $('localAudio').files?.[0];
    if (!file) return err('localError', 'Pilih file audio dulu.');
    if (file.size > 80 * 1024 * 1024) return err('localError', 'Ukuran audio maksimal 80 MB.');
    const button = $('localForm').querySelector('button');
    button.disabled = true; button.textContent = 'Memproses audio…';
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let binary = '';
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      const res = await fetch('../api/imports/local', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ filename: file.name, data: btoa(binary) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Gagal (${res.status})`);
      item = data; lastLyricsKey = ''; slugEdited = false; location.hash = item.id;
      $('songTitle').value = item.suggested?.title || '';
      $('songArtist').value = '';
      $('songSlug').value = slugify($('songTitle').value);
      show('localBox', false); show('urlBox', false);
      render();
    } catch (error) { err('localError', error.message); }
    finally { button.disabled = false; button.textContent = 'Gunakan audio'; }
  };

  $('urlForm').onsubmit = async e => {
    e.preventDefault(); err('urlError');
    if (!token) return askToken('Masukkan token dulu.');
    try {
      item = await api('', { url: $('urlInput').value });
      location.hash = item.id; render(); watch();
    } catch (error) { err('urlError', error.message); }
  };

  function watch() {
    clearTimeout(poll);
    poll = setTimeout(async () => {
      try { item = await api(`/${item.id}`); render(); } catch (error) { err('urlError', error.message); show('progressBox', false); return; }
      if (BUSY.includes(item.status)) watch();
    }, 1500);
  }

  function render() {
    const busy = BUSY.includes(item.status);
    show('progressBox', busy);
    if (busy) {
      $('progressTitle').textContent = { creating: 'Membuat lagumu.', syncing: 'Whisper mendengarkan vokal.' }[item.status] || 'Menganalisis video.';
      $('progressPhase').textContent = `${item.phase || ''}${item.title ? ' · ' + item.title : ''}`;
      if (item.progress != null) $('progressBar').value = item.progress; else $('progressBar').removeAttribute('value');
    }
    $('createBtn').disabled = busy;
    $('whisperSync').disabled = busy;
    if ($('createHint')) $('createHint').textContent = item.aiConfigured
      ? `AI aktif${item.aiModel ? ` · ${item.aiModel}` : ''}: AI akan menyusun kode, highlight, dan arahan kamera.`
      : 'AI belum aktif: isi LYRIC_AI_URL, LYRIC_AI_KEY, dan LYRIC_AI_MODEL di .env server. Tanpa itu hasil hanya kode fallback sederhana.';
    err('whisperError', item.syncError);
    if (item.status === 'error' && !item.lyrics) { err(item.source === 'local' ? 'localError' : 'urlError', item.error); show(item.source === 'local' ? 'localBox' : 'urlBox'); return; }
    if (!item.lyrics) return;
    loadDraft();

    show('reviewBox'); show('cutBox');
    $('videoTitle').textContent = item.title ? `${item.source === 'local' ? 'Audio' : 'Video'}: ${item.title}` : '';
    if ($('audio').dataset.import !== item.id) {
      stopLoop(); $('audio').dataset.import = item.id;
      $('audio').src = `../api/imports/${item.id}/audio`;
    }
    const guessed = item.lyrics.lines.filter(l => !l.matched).length;
    $('lyricsNote').textContent = item.lyrics.note || '';
    $('lyricsNote').classList.toggle('ic-note--warn', !item.lyrics.found || guessed > 0);
    show('syncStart', item.lyrics.lines.length > 0 && !sync);
    const key = JSON.stringify(item.lyrics.lines);
    if (key !== lastLyricsKey) {
      lastLyricsKey = key;
      const baseKeys = lineKeys(item.lyrics.lines);
      $('lyricsEditor').value = item.lyrics.lines.map((l,i) => {
        const key = baseKeys[i];
        return `[${stamp(draft.edits[key]?.time ?? l.time)}] ${l.text}`;
      }).join('\n');
      if (draft.base === key && typeof draft.lyrics === 'string') $('lyricsEditor').value = draft.lyrics;
      $('unmatched').textContent = guessed ? `${guessed} dari ${item.lyrics.lines.length} baris waktunya masih perkiraan. Cukup sinkronkan baris di bagian yang mau kamu pakai.` : '';
      $('findBox').open = !item.lyrics.found;
      const times = item.lyrics.lines.map(l => l.time);
      if (!$('cutStart').value || !$('cutEnd').value) {
        $('cutStart').value = stamp(times.length ? Math.max(0, times[0] - 1.5) : 0);
        $('cutEnd').value = stamp(Math.min(item.duration, times.length ? times.at(-1) + 6 : item.duration));
      }
      if (!$('lrcTrack').value) { $('lrcTrack').value = item.suggested?.title || ''; $('lrcArtist').value = item.suggested?.artist || ''; }
      if (!$('songTitle').value) { $('songTitle').value = item.suggested?.title || item.title || ''; $('songArtist').value = item.suggested?.artist || ''; }
      if (!slugEdited) $('songSlug').value = slugify($('songTitle').value);
      updateCut(); refreshPhrase();
    }
    if (item.status === 'error') err('createError', item.error); else err('createError');
    if (item.status === 'created' && item.song) {
      show('doneBox');
      const link = `player.html?song=${encodeURIComponent(item.song.slug)}`;
      $('doneText').innerHTML = '';
      const a = document.createElement('a'); a.href = link; a.className = 'ic-btn ic-btn--primary'; a.textContent = `Putar ${item.song.title}`;
      const by = Object.assign(document.createElement('p'), { className: 'ic-muted', textContent: `${item.song.code === 'plain' ? 'Kode fallback sederhana (AI tidak berhasil dipakai).' : `Kode dibuat oleh AI ${item.song.code}.`} File ada di songs/${item.song.slug}/.` });
      $('doneText').append(a, by);
      show('doneProblems', item.song.problems?.length > 0);
      $('doneList').replaceChildren(...(item.song.problems || []).map(p => Object.assign(document.createElement('li'), { textContent: p })));
    }
  }

  function updateCut() {
    const s = seconds($('cutStart').value), e = seconds($('cutEnd').value);
    const lines = $('lyricsEditor').value.split('\n').filter(l => { const m = /^\[(\d+:\d+(?:[.,]\d+)?)\]/.exec(l); return m && seconds(m[1]) >= s && seconds(m[1]) < e - 0.5; }).length;
    $('cutInfo').textContent = Number.isFinite(s) && Number.isFinite(e) && e > s
      ? `Panjang ${stamp(e - s)} · ${lines} baris lirik di dalam potongan · audio total ${stamp(item?.duration || 0)}` : 'Waktu tidak valid.';
  }
  for (const id of ['cutStart', 'cutEnd', 'lyricsEditor']) $(id).addEventListener('input', updateCut);
  $('cutStartNow').onclick = () => { $('cutStart').value = stamp($('audio').currentTime); updateCut(); };
  $('cutEndNow').onclick = () => { $('cutEnd').value = stamp($('audio').currentTime); updateCut(); };
  $('songTitle').addEventListener('input', () => { if (!slugEdited) $('songSlug').value = slugify($('songTitle').value); });
  $('songSlug').addEventListener('input', () => { slugEdited = true; });

  // Click a lyric line → play from there.
  $('lyricsEditor').addEventListener('click', () => {
    if (sync) return;
    const ta = $('lyricsEditor');
    const line = ta.value.slice(0, ta.selectionStart).split('\n').length - 1;
    const m = /^\[(\d+:\d+(?:[.,]\d+)?)\]/.exec(ta.value.split('\n')[line] || '');
    phraseIndex = Math.max(0,editorRows().findIndex(r => r.i === line)); stopLoop(); refreshPhrase();
    if (m) { $('audio').currentTime = Math.max(0, seconds(m[1]) - 0.3); $('audio').play().catch(() => {}); }
  });

  // Tap sync: the audio plays, each tap stamps the next line (minus a typical reaction time).
  const LINE = /^\[(\d+:\d+(?:[.,]\d+)?)\]\s?(.*)$/;
  const REACTION = 0.15;
  const editorRows = () => $('lyricsEditor').value.split('\n')
    .map((l, i) => { const m = LINE.exec(l); return m ? { i, time: seconds(m[1]), text: m[2] } : null; }).filter(Boolean);
  $('lyricsEditor').addEventListener('input', () => {
    draft.base = lastLyricsKey; draft.lyrics = $('lyricsEditor').value; saveDraft();
  });
  $('lyricsEditor').addEventListener('change', () => {
    const rows = editorRows(), keys = lineKeys(rows);
    const baseTimes = new Map(lineKeys(item.lyrics.lines).map((key,i) => [key,item.lyrics.lines[i].time]));
    rows.forEach((row,i) => {
      if (baseTimes.has(keys[i]) && (row.time !== baseTimes.get(keys[i]) || draft.edits[keys[i]]?.time != null)) {
        draft.edits[keys[i]] = { ...draft.edits[keys[i]], time: row.time };
      }
    });
    stopLoop(); saveDraft(); refreshPhrase();
  });
  function currentPhrase() {
    const rows = editorRows();
    phraseIndex = Math.min(phraseIndex, Math.max(0, rows.length - 1));
    const row = rows[phraseIndex];
    if (!row) return null;
    const key = lineKeys(rows)[phraseIndex], end = rows[phraseIndex+1]?.time ?? item.duration;
    const base = item.lyrics.lines[lineKeys(item.lyrics.lines).indexOf(key)];
    const edit = draft.edits[key] ?? {};
    const result = reviewLine(row, end, base, edit);
    const words = result.words.length ? result.words : wordTimeline(row.text, row.time, Math.min(end,row.time+4.5));
    return { row, key, end, words, edit };
  }
  function refreshPhrase() {
    const p = currentPhrase(), index = $('wordList').selectedIndex;
    $('wordList').replaceChildren();
    $('phraseLabel').textContent = p?.row.text || 'Pilih baris lirik.';
    if (!p) return;
    p.words.forEach((w,i) => $('wordList').add(new Option(w.text + ' · ' + ({estimate:'perkiraan',manual:'manual',whisper:'Whisper'}[w.source]),i)));
    $('wordList').selectedIndex = Math.max(0,Math.min(index,p.words.length-1));
    $('wordTime').value = p.words[$('wordList').selectedIndex]?.start.toFixed(2) ?? '';
    $('phraseShot').value = p.edit.shot || '';
    $('reviewStatus').textContent = p.edit.accent ? 'Aksen: ' + p.edit.accent : '';
  }
  function editPhrase(p, patch) {
    draft.edits[p.key] = { ...p.edit, ...patch }; saveDraft(); refreshPhrase();
  }
  for (const [id, fraction] of [['phraseFirst',0], ['phraseMiddle',0.5], ['phraseLast',1]]) {
    $(id).onclick = () => {
      const from = seconds($('cutStart').value), to = seconds($('cutEnd').value);
      const rows = editorRows(), inside = rows.filter(row => row.time >= from && row.time < to);
      if (!inside.length) return;
      const row = inside[Math.round((inside.length-1)*fraction)];
      phraseIndex = rows.indexOf(row);
      const ta = $('lyricsEditor'), raw = ta.value.split('\n');
      const caret = raw.slice(0,row.i).reduce((n,s) => n + s.length + 1,0);
      ta.setSelectionRange(caret,caret+raw[row.i].length);
      stopLoop(); refreshPhrase(); $('audio').currentTime = row.time; $('audio').play().catch(() => {});
    };
  }
  $('wordList').onchange = refreshPhrase;
  $('phraseShot').onchange = () => { const p=currentPhrase(); if(p) editPhrase(p,{shot:$('phraseShot').value}); };
  $('accentWord').onclick = () => {
    const p = currentPhrase(), word = p?.words[$('wordList').selectedIndex];
    if (word) editPhrase(p,{ accent: p.edit.accent === word.text ? '' : word.text });
  };
  $('saveWord').onclick = () => {
    const p = currentPhrase(), i = $('wordList').selectedIndex, time = $('wordTime').valueAsNumber;
    if (!p?.words[i]) return;
    if (!Number.isFinite(time) || time < (p.words[i-1]?.start ?? p.row.time) || time >= (p.words[i+1]?.start ?? p.end)) {
      $('reviewStatus').textContent = 'Waktu kata harus berada di antara awal kata sebelumnya dan berikutnya.'; return;
    }
    editPhrase(p,{onsets:{...p.edit.onsets,[i]:time-p.row.time}});
  };
  function stopLoop() { loop = null; $('phraseLoop').textContent = 'Ulangi frasa'; }
  $('phraseLoop').onclick = () => {
    if (loop) { stopLoop(); $('audio').pause(); return; }
    const p = currentPhrase(); if (!p || !(p.end > p.row.time)) return;
    loop = { start:p.row.time, end:p.end }; $('phraseLoop').textContent = 'Hentikan pengulangan';
    $('audio').currentTime = loop.start; $('audio').play().catch(stopLoop);
  };
  $('audio').addEventListener('timeupdate', () => { if(loop && $('audio').currentTime >= loop.end) $('audio').currentTime = loop.start; });
  $('audio').addEventListener('ended', () => { if(loop) { $('audio').currentTime=loop.start; $('audio').play().catch(stopLoop); } });
  $('applyShift').onclick = () => {
    const rows = editorRows(), keys = lineKeys(rows), shift = $('shift').valueAsNumber;
    const from = seconds($('cutStart').value), to = seconds($('cutEnd').value);
    if (!Number.isFinite(shift)) return;
    const times = rows.map(r => r.time >= from && r.time < to ? Math.round((r.time + shift)*100)/100 : r.time);
    if (times.some((t,i) => t<0 || t>=item.duration || (i && t<=times[i-1]))) {
      $('reviewStatus').textContent = 'Pergeseran melewati batas audio atau frasa lain.'; return;
    }
    const lines = $('lyricsEditor').value.split('\n');
    rows.forEach((r,i) => { if(times[i] !== r.time) {
      lines[r.i] = `[${stamp(times[i])}] ${r.text}`;
      draft.edits[keys[i]] = {...draft.edits[keys[i]],time:times[i]};
    }});
    stopLoop(); $('lyricsEditor').value=lines.join('\n');
    draft.base = lastLyricsKey; draft.lyrics = $('lyricsEditor').value; saveDraft(); refreshPhrase(); updateCut();
  };
  for (const category of ['timing','visual']) $(category+'Minutes').oninput = e => {
    const n=e.target.valueAsNumber;
    if (Number.isFinite(n) && n>=0) draft.minutes[category]=n; else delete draft.minutes[category];
    saveDraft();
  };
  function renderSync() {
    const { rows, k, from } = sync;
    $('syncPrev').textContent = k > from ? `${stamp(rows[k - 1].time)} · ${rows[k - 1].text}` : '';
    $('syncNow').textContent = rows[k]?.text ?? '';
    $('syncNext').textContent = rows[k + 1] ? `berikutnya: ${rows[k + 1].text}` : (rows[k] ? 'baris terakhir' : '');
    $('syncCount').textContent = `${k - from} baris ditandai · baris ${k + 1} dari ${rows.length}`;
    $('syncBack').disabled = k <= from;
  }
  function writeRow(row) {
    const lines = $('lyricsEditor').value.split('\n');
    lines[row.i] = `[${stamp(row.time)}] ${row.text}`;
    const ta = $('lyricsEditor');
    ta.value = lines.join('\n');
    draft.base = lastLyricsKey; draft.lyrics = ta.value;
    // Keep the line being synced in view (replacing the value scrolls a textarea to the end).
    const lh = parseFloat(getComputedStyle(ta).lineHeight) || 21;
    ta.scrollTop = Math.max(0, (row.i - 3) * lh);
  }
  $('syncOpen').onclick = () => {
    const rows = editorRows();
    if (!rows.length) return;
    const ta = $('lyricsEditor');
    const caret = ta.value.slice(0, ta.selectionStart).split('\n').length - 1;
    const k = Math.max(0, rows.findIndex(r => r.i >= caret));
    stopLoop(); sync = { rows, k, from: k };
    ta.readOnly = true; show('syncStart', false); show('syncBox');
    const audio = $('audio');
    audio.currentTime = Math.max(0, (audio.currentTime || rows[k].time) - 3);
    audio.play().catch(() => {});
    renderSync(); $('syncBox').focus();
  };
  function tap() {
    if (!sync || !sync.rows[sync.k]) return;
    const { rows } = sync;
    const floor = sync.k > sync.from ? rows[sync.k - 1].time + 0.2 : 0;
    rows[sync.k].time = Math.max(floor, $('audio').currentTime - REACTION);
    writeRow(rows[sync.k]);
    const key = lineKeys(rows)[sync.k]; draft.edits[key] = { ...draft.edits[key], time:rows[sync.k].time }; saveDraft();
    sync.k++;
    if (!rows[sync.k]) return finishSync();
    renderSync();
  }
  function back() {
    if (!sync || sync.k <= sync.from) return;
    sync.k--;
    $('audio').currentTime = Math.max(0, sync.rows[sync.k].time - 3);
    $('audio').play().catch(() => {});
    renderSync();
  }
  function finishSync() {
    if (!sync) return;
    const count = sync.k - sync.from;
    sync = null;
    $('audio').pause(); $('lyricsEditor').readOnly = false; show('syncBox', false); show('syncStart');
    if (count) $('unmatched').textContent = `${count} baris disinkronkan manual. Klik baris untuk mengecek, atau sinkronkan lagi dari baris mana pun.`;
    updateCut();
  }
  $('syncTap').onclick = tap; $('syncBack').onclick = back; $('syncDone').onclick = finishSync;
  document.addEventListener('keydown', e => {
    if (!sync || e.ctrlKey || e.metaKey || e.altKey) return;
    const act = { Space: tap, Backspace: back, Escape: finishSync }[e.code];
    if (act) { e.preventDefault(); act(); }
  });
  // A focused button would also "click" on Space's keyup: one tap, not two.
  document.addEventListener('keyup', e => { if (e.code === 'Space' && e.target.closest?.('#syncBox')) e.preventDefault(); });
  $('syncTap').addEventListener('mousedown', e => e.preventDefault()); // keep focus on the box

  $('whisperSync').onclick = async () => {
    err('whisperError');
    const start = seconds($('cutStart').value), end = seconds($('cutEnd').value);
    if (!(end > start)) return err('whisperError', 'Isi dulu Mulai dan Selesai di langkah 03: Whisper hanya mendengarkan potongan itu.');
    stopLoop(); if (sync) finishSync();
    try {
      item = await api(`/${item.id}/whisper`, { lyrics: $('lyricsEditor').value, start, end });
      render(); watch();
    } catch (error) { err('whisperError', error.message); }
  };

  $('lrcSearch').onclick = async () => {
    err('findError'); $('lrcSearch').disabled = true;
    try {
      const { results } = await api(`/${item.id}/lrclib`, { track: $('lrcTrack').value, artist: $('lrcArtist').value });
      $('lrcResults').replaceChildren(...(results.length ? results : []).map(r => {
        const row = document.createElement('div'); row.className = 'ic-result';
        const text = document.createElement('div');
        text.append(Object.assign(document.createElement('div'), { textContent: `${r.track} — ${r.artist}${r.synced ? ' · LRC' : ' · polos'} · ${stamp(r.duration || 0)}` }),
          Object.assign(document.createElement('small'), { textContent: r.preview }));
        const use = Object.assign(document.createElement('button'), { textContent: 'Pakai lirik ini', className: 'ic-btn ic-btn--secondary ic-btn--sm' });
        use.onclick = () => useLyrics({ lrclibId: r.id }, use);
        row.append(text, use); return row;
      }));
      if (!results.length) err('findError', 'Tidak ada hasil. Coba judul lain atau tempel lirik.');
    } catch (error) { err('findError', error.message); }
    $('lrcSearch').disabled = false;
  };
  $('pasteAlign').onclick = () => useLyrics({ text: $('pasteText').value }, $('pasteAlign'));
  async function useLyrics(body, button) {
    err('findError'); button.disabled = true;
    try { item = await api(`/${item.id}/lyrics`, body); $('cutStart').value = ''; $('cutEnd').value = ''; render(); $('findBox').open = false; }
    catch (error) { err('findError', error.message); }
    button.disabled = false;
  }

  $('createBtn').onclick = async () => {
    err('createError'); show('doneBox', false);
    try {
      item = await api(`/${item.id}/song`, {
        edits: draft.edits, minutes: draft.minutes, title: $('songTitle').value, artist: $('songArtist').value, slug: $('songSlug').value,
        start: seconds($('cutStart').value), end: seconds($('cutEnd').value), lyrics: $('lyricsEditor').value,
      });
      render(); watch();
    } catch (error) { err('createError', error.message); }
  };

  window.addEventListener('hashchange', () => { if (location.hash.slice(1) !== item?.id) location.reload(); });

  (async () => {
    if (!token) askToken();
    show('urlBox');
    const id = location.hash.slice(1);
    if (/^[0-9a-f-]{36}$/.test(id)) {
      try { item = await api(`/${id}`); show('localBox', false); show('urlBox', false); render(); if (BUSY.includes(item.status)) watch(); return; }
      catch (_) { location.hash = ''; }
    }
    show('urlBox');
  })();
})();
