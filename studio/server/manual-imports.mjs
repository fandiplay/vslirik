import { Imports, slugify } from './imports.mjs';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const WORK = path.join(ROOT, '.work');
const MAX_BYTES = 80 * 1024 * 1024;
const ALLOWED = new Set(['.mp3', '.wav', '.m4a', '.aac', '.flac', '.ogg', '.opus']);

function probe(bin, file) {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, ['-v','error','-show_entries','format=duration','-of','csv=p=0',file]);
    let out = '', error = '';
    child.stdout.on('data', c => out += c);
    child.stderr.on('data', c => error += c);
    child.on('error', reject);
    child.on('close', code => code === 0 ? resolve(Number(out.trim())) : reject(new Error(error || 'Audio tidak bisa dibaca FFprobe.')));
  });
}

export class ManualImports extends Imports {
  view(item) {
    return { ...super.view(item), aiConfigured: Boolean(this.ai?.key && this.ai?.url && this.ai?.model), aiModel: this.ai?.model || null };
  }

  async startLocal({ filename, buffer }) {
    if (!Buffer.isBuffer(buffer) || !buffer.length || buffer.length > MAX_BYTES) {
      throw Object.assign(new Error('Audio kosong atau melebihi batas 80 MB.'), { status: 413 });
    }
    const ext = path.extname(String(filename || '')).toLowerCase();
    if (!ALLOWED.has(ext)) throw Object.assign(new Error('Format audio didukung: MP3, WAV, M4A, AAC, FLAC, OGG, OPUS.'), { status: 415 });
    const active = [...this.items.values()].filter(i => ['queued','analyzing','creating','syncing'].includes(i.status)).length;
    if (active >= 2) throw Object.assign(new Error('Masih ada proses lain. Coba lagi sebentar lagi.'), { status: 429 });
    const id = randomUUID(), dir = path.join(WORK, id);
    await mkdir(dir, { recursive: true });
    const upload = path.join(dir, 'upload' + ext);
    const track = path.join(dir, 'track.m4a');
    await writeFile(upload, buffer);
    try {
      await new Promise((resolve, reject) => {
        const child = spawn(this.ffmpeg, ['-hide_banner','-loglevel','error','-y','-i',upload,'-vn','-ac','2','-ar','44100','-c:a','aac','-b:a','192k',track]);
        let error = ''; child.stderr.on('data', c => error += c);
        child.on('error', reject); child.on('close', code => code === 0 ? resolve() : reject(new Error(error || 'FFmpeg gagal mengonversi audio.')));
      });
      const duration = await probe(this.ffprobe, track);
      if (!Number.isFinite(duration) || duration < 5) throw new Error('Durasi audio tidak valid atau kurang dari 5 detik.');
      if (duration > 15 * 60) throw new Error('Audio terlalu panjang (maksimal 15 menit).');
      const item = {
        id, url: null, source: 'local', title: path.basename(filename, ext).slice(0,120) || 'Audio lokal',
        channel: null, duration: Math.round(duration * 100) / 100,
        status: 'ready', phase: null, progress: null, error: null,
        lyrics: { source: 'manual', found: false, note: 'Audio lokal siap. Tempel lirik di bawah, lalu sinkronkan manual.', lines: [] },
        candidates: [], song: null, createdAt: Date.now(),
        suggested: { title: path.basename(filename, ext).replace(/[_-]+/g,' ').trim() || 'Lagu baru', artist: '' },
      };
      this.items.set(id, item);
      await this.persist(item);
      return item;
    } catch (error) {
      await import('node:fs/promises').then(({rm}) => rm(dir, {recursive:true, force:true}));
      throw error;
    }
  }
}
