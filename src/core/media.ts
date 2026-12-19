import { PEAKS_PER_SEC, store } from './store';
import type { MediaItem, MediaKind, Project } from './types';
import { uid } from './utils';
import { idb } from './db';

const THUMB_H = 54;

function kindOf(file: File): MediaKind | null {
  if (file.type.startsWith('video/')) return 'video';
  if (file.type.startsWith('audio/')) return 'audio';
  if (file.type.startsWith('image/')) return 'image';
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  if (['mp4', 'mov', 'webm', 'mkv', 'm4v', 'avi', '3gp'].includes(ext)) return 'video';
  if (['mp3', 'wav', 'aac', 'm4a', 'ogg', 'flac', 'opus'].includes(ext)) return 'audio';
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'avif', 'heic', 'svg'].includes(ext)) return 'image';
  return null;
}

function loadVideoMeta(url: string): Promise<HTMLVideoElement> {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video');
    v.preload = 'auto';
    v.muted = true;
    v.playsInline = true;
    v.src = url;
    v.onloadedmetadata = () => resolve(v);
    v.onerror = () => reject(new Error('Unsupported video'));
  });
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error('Unsupported image'));
    i.src = url;
  });
}

function seek(v: HTMLVideoElement, t: number) {
  return new Promise<void>((resolve) => {
    const done = () => {
      v.removeEventListener('seeked', done);
      resolve();
    };
    v.addEventListener('seeked', done);
    v.currentTime = t;
    setTimeout(done, 1500);
  });
}

async function makeSprite(v: HTMLVideoElement, count: number) {
  const ar = v.videoWidth / Math.max(1, v.videoHeight) || 16 / 9;
  const w = Math.round(THUMB_H * ar);
  const c = document.createElement('canvas');
  c.width = w * count;
  c.height = THUMB_H;
  const ctx = c.getContext('2d')!;
  for (let i = 0; i < count; i++) {
    await seek(v, Math.min(v.duration - 0.05, (v.duration * (i + 0.5)) / count));
    ctx.drawImage(v, i * w, 0, w, THUMB_H);
  }
  return c.toDataURL('image/jpeg', 0.7);
}

async function computePeaks(file: Blob): Promise<number[] | undefined> {
  try {
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    const ctx = new AC();
    const buf = await ctx.decodeAudioData(await file.arrayBuffer());
    ctx.close();
    const data = buf.getChannelData(0);
    const n = Math.max(1, Math.floor(buf.duration * PEAKS_PER_SEC));
    const step = Math.floor(data.length / n);
    const peaks: number[] = new Array(n);
    let max = 0.0001;
    for (let i = 0; i < n; i++) {
      let m = 0;
      for (let j = i * step, e = j + step; j < e; j += 4) {
        const a = Math.abs(data[j]);
        if (a > m) m = a;
      }
      peaks[i] = m;
      if (m > max) max = m;
    }
    return peaks.map((p) => +(p / max).toFixed(3));
  } catch {
    return undefined;
  }
}

async function analyse(item: MediaItem, file: Blob) {
  if (item.kind === 'video') {
    const v = await loadVideoMeta(item.url);
    const count = Math.min(24, Math.max(4, Math.ceil(item.duration / 2)));
    store.patchMedia(item.id, { sprite: await makeSprite(v, count), spriteCount: count });
    v.src = '';
  }
  if (item.kind === 'image') {
    const i = await loadImage(item.url);
    const c = document.createElement('canvas');
    const w = Math.round((THUMB_H * i.naturalWidth) / Math.max(1, i.naturalHeight));
    c.width = Math.max(1, w);
    c.height = THUMB_H;
    c.getContext('2d')!.drawImage(i, 0, 0, c.width, c.height);
    store.patchMedia(item.id, { sprite: c.toDataURL('image/jpeg', 0.75), spriteCount: 1 });
  }
  if (item.kind !== 'image') {
    const peaks = await computePeaks(file);
    if (peaks) store.patchMedia(item.id, { peaks });
  }
}

export async function importFile(file: File, forcedId?: string): Promise<MediaItem | null> {
  const kind = kindOf(file);
  if (!kind) {
    store.toast(`Unsupported file: ${file.name}`);
    return null;
  }
  const url = URL.createObjectURL(file);
  let duration = 5,
    width = 0,
    height = 0;
  try {
    if (kind === 'image') {
      const i = await loadImage(url);
      width = i.naturalWidth;
      height = i.naturalHeight;
    } else {
      const v = await loadVideoMeta(url);
      duration = isFinite(v.duration) ? v.duration : 10;
      width = v.videoWidth;
      height = v.videoHeight;
      v.src = '';
    }
  } catch {
    store.toast(`Could not open ${file.name}`);
    return null;
  }
  const item: MediaItem = { id: forcedId || uid('med'), name: file.name, kind, url, duration, width, height, size: file.size };
  store.addMedia(item);
  idb.put(`media:${item.id}`, file);
  analyse(item, file).catch(() => undefined);
  return item;
}

export async function importFiles(files: FileList | File[], addToTimeline = false) {
  for (const f of Array.from(files)) {
    // relink missing media by name
    const missing = Object.values(store.media).find((m) => m.missing && m.name === f.name);
    const item = await importFile(f, missing?.id);
    if (item && addToTimeline && !missing) store.addMediaToTimeline(item.id);
  }
}

export function pickFiles(addToTimeline = false) {
  const input = document.createElement('input');
  input.type = 'file';
  input.multiple = true;
  input.accept = 'video/*,audio/*,image/*';
  input.onchange = () => input.files && importFiles(input.files, addToTimeline);
  input.click();
}

// ---------- autosave and restore ----------

let saveTimer: number | undefined;
export function scheduleAutosave() {
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    const media = Object.values(store.media).map(({ url, sprite, peaks, ...m }) => m);
    idb.put('project', JSON.stringify(store.project));
    idb.put('mediaList', JSON.stringify(media));
  }, 600);
}

export async function restoreSession() {
  const p = await idb.get<string>('project');
  const list = await idb.get<string>('mediaList');
  if (!p) return false;
  try {
    const project: Project = JSON.parse(p);
    store.loadProject(project);
    const media: MediaItem[] = list ? JSON.parse(list) : [];
    for (const m of media) {
      const blob = await idb.get<Blob>(`media:${m.id}`);
      if (blob) {
        const item: MediaItem = { ...m, url: URL.createObjectURL(blob) };
        store.addMedia(item);
        analyse(item, blob).catch(() => undefined);
      } else store.addMedia({ ...m, url: '', missing: true });
    }
    return true;
  } catch {
    return false;
  }
}

export function newProjectReset(p: Project) {
  for (const m of Object.values(store.media)) {
    if (m.url) URL.revokeObjectURL(m.url);
    idb.del(`media:${m.id}`);
  }
  store.media = {};
  store.loadProject(p);
  scheduleAutosave();
}

/** Save the project as a .cxmotion file (media is relinked by file name when opened). */
export function projectFileBlob() {
  const media = Object.values(store.media).map(({ url, sprite, peaks, ...m }) => m);
  return new Blob([JSON.stringify({ app: 'Codexus Motion', format: 1, project: store.project, media }, null, 1)], { type: 'application/json' });
}

export function openProjectFile() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.cxmotion,application/json';
  input.onchange = async () => {
    const f = input.files?.[0];
    if (f) openProjectText(await f.text());
  };
  input.click();
}

export function openProjectText(text: string) {
  try {
    const data = JSON.parse(text);
    if (data.app !== 'Codexus Motion') throw new Error();
    newProjectReset(data.project);
    for (const m of data.media as MediaItem[]) store.addMedia({ ...m, url: '', missing: true });
    store.toast('Project opened. Import the original media files to relink them.');
  } catch {
    store.toast('This is not a Codexus Motion project file');
  }
}

(window as any).__cxmMedia = { projectFileBlob, openProjectText, importFile };
