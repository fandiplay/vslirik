// Loads songs/<slug>/: song.json, envelopes.json and the choreography (the song's own choreography.mjs, or
// the default one driven by lyrics.txt). Runs in the browser and in Node (pass readText for file: URLs).
import * as lib from './lib.js';
import { defaultChoreography } from './default-choreography.js';

export const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

async function fetchText(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${new URL(url).pathname} tidak ditemukan (${response.status})`);
  return response.text();
}

/**
 * @param {URL|string} dir  URL of the song folder, ending in "/"
 * @param {{readText?:(url:URL)=>Promise<string>, importModule?:(href:string)=>Promise<any>}} [io]
 */
export async function loadSong(dir, { readText = fetchText, importModule = href => import(href) } = {}) {
  dir = new URL(dir);
  const load = name => {
    if (!/^[\w.-]+$/.test(name) || name.startsWith('.')) throw new Error(`Nama berkas tidak valid: ${name}`);
    return readText(new URL(name, dir));
  };
  const song = JSON.parse(await load('song.json'));
  let envelope = null;
  try { envelope = JSON.parse(await load(song.envelopes || 'envelopes.json')); } catch (_) { /* engine falls back to a synthetic pulse */ }

  const choreograph = song.choreography
    ? (await importModule(new URL(song.choreography, dir).href)).default
    : defaultChoreography;
  const choreo = await choreograph({ song, lib, load, envelope });

  const { META, LINES, CAMERA_SHOTS } = choreo;
  if (!META || !(META.duration > 0)) throw new Error('Koreografi tidak punya META.duration.');
  if (!Array.isArray(LINES) || !LINES.length) throw new Error('Koreografi tidak punya baris (LINES).');
  if (!Array.isArray(CAMERA_SHOTS) || CAMERA_SHOTS.length < 2) throw new Error('Koreografi butuh minimal 2 CAMERA_SHOTS.');
  if (!choreo.PALETTE) choreo.PALETTE = { ...lib.BASE_PALETTE };
  return { song, choreo, envelope, dir, audioUrl: new URL(song.audio || 'audio.mp3', dir).href };
}
