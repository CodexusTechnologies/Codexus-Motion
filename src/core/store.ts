import { useSyncExternalStore } from 'react';
import type { Clip, ClipKind, Keyframe, LeftTab, MediaItem, Project, Track, TrackKind, Transform } from './types';
import { BASE_TEXT, DEFAULT_FILTERS } from './presets';
import { clamp, uid } from './utils';

export const PEAKS_PER_SEC = 40;

export function newTrack(kind: TrackKind, n = 1): Track {
  const names: Record<TrackKind, string> = { video: 'Main', overlay: 'Overlay', text: 'Text', audio: 'Audio' };
  return { id: uid('trk'), kind, name: kind === 'video' ? 'Main' : `${names[kind]} ${n}`, muted: false, hidden: false, locked: false };
}

export function newProject(): Project {
  return {
    id: uid('prj'),
    name: 'Untitled Project',
    width: 1920,
    height: 1080,
    fps: 30,
    background: '#000000',
    magnetic: true,
    tracks: [newTrack('text'), newTrack('overlay'), newTrack('video'), newTrack('audio')],
    clips: [],
    markers: [],
    version: 1,
  };
}

const baseTransform = (): Transform => ({ x: 0.5, y: 0.5, scale: 1, rotation: 0, opacity: 1 });

export function makeClip(kind: ClipKind, trackId: string, start: number, duration: number, extra: Partial<Clip> = {}): Clip {
  return {
    id: uid('clp'),
    trackId,
    kind,
    name: kind,
    start,
    in: 0,
    duration,
    speed: 1,
    volume: 1,
    muted: false,
    audioFadeIn: 0,
    audioFadeOut: 0,
    fit: kind === 'image' || kind === 'video' ? 'contain' : 'stretch',
    blend: 'source-over',
    transform: baseTransform(),
    keyframes: [],
    filters: { ...DEFAULT_FILTERS },
    look: 'none',
    transitionIn: { type: 'none', duration: 0.5 },
    transitionOut: { type: 'none', duration: 0.5 },
    chroma: { enabled: false, color: '#00ff00', similarity: 0.18, smoothness: 0.08 },
    ...extra,
  };
}

interface UIState {
  selectedId: string | null;
  playing: boolean;
  pps: number; // timeline pixels per second
  snap: boolean;
  leftTab: LeftTab;
  sheet: string | null; // mobile bottom sheet
  exportOpen: boolean;
  toast: string | null;
  inspectorTab: string;
  aboutOpen: boolean;
}

type Listener = () => void;

class Store {
  project: Project = newProject();
  media: Record<string, MediaItem> = {};
  ui: UIState = {
    selectedId: null,
    playing: false,
    pps: 60,
    snap: true,
    leftTab: 'media',
    sheet: null,
    exportOpen: false,
    toast: null,
    inspectorTab: 'basic',
    aboutOpen: false,
  };
  time = 0;
  version = 0;
  timeVersion = 0;
  past: string[] = [];
  future: string[] = [];
  private listeners = new Set<Listener>();
  private timeListeners = new Set<Listener>();
  private gestureOpen = false;
  onChange: (() => void) | null = null;

  subscribe = (l: Listener) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
  subscribeTime = (l: Listener) => {
    this.timeListeners.add(l);
    return () => this.timeListeners.delete(l);
  };
  emit() {
    this.version++;
    this.listeners.forEach((l) => l());
  }

  setUI(p: Partial<UIState>) {
    this.ui = { ...this.ui, ...p };
    this.emit();
  }

  toast(msg: string) {
    this.setUI({ toast: msg });
    clearTimeout((this as any)._tt);
    (this as any)._tt = setTimeout(() => this.setUI({ toast: null }), 2200);
  }

  setTime(t: number) {
    this.time = clamp(t, 0, Math.max(this.duration(), 0));
    this.timeVersion++;
    this.timeListeners.forEach((l) => l());
  }

  duration() {
    let d = 0;
    for (const c of this.project.clips) d = Math.max(d, c.start + c.duration);
    return d;
  }

  /** Mutate the project. When record is true, an undo step is stored. */
  update(fn: (p: Project) => void, record = true) {
    if (record && !this.gestureOpen) this.pushHistory();
    const draft: Project = structuredClone(this.project);
    fn(draft);
    if (draft.magnetic && !this.gestureOpen) packMain(draft);
    this.project = draft;
    this.emit();
    this.onChange?.();
  }

  beginGesture() {
    if (this.gestureOpen) return;
    this.pushHistory();
    this.gestureOpen = true;
  }
  endGesture() {
    if (!this.gestureOpen) return;
    this.gestureOpen = false;
    this.update(() => {}, false);
  }

  private pushHistory() {
    this.past.push(JSON.stringify(this.project));
    if (this.past.length > 120) this.past.shift();
    this.future = [];
  }

  undo() {
    const prev = this.past.pop();
    if (!prev) return;
    this.future.push(JSON.stringify(this.project));
    this.project = JSON.parse(prev);
    this.emit();
    this.onChange?.();
  }
  redo() {
    const next = this.future.pop();
    if (!next) return;
    this.past.push(JSON.stringify(this.project));
    this.project = JSON.parse(next);
    this.emit();
    this.onChange?.();
  }

  loadProject(p: Project) {
    this.project = p;
    this.past = [];
    this.future = [];
    this.ui = { ...this.ui, selectedId: null };
    this.emit();
    this.setTime(0);
  }

  addMedia(m: MediaItem) {
    this.media = { ...this.media, [m.id]: m };
    this.emit();
    this.onChange?.();
  }
  patchMedia(id: string, p: Partial<MediaItem>) {
    if (!this.media[id]) return;
    this.media = { ...this.media, [id]: { ...this.media[id], ...p } };
    this.emit();
  }
  removeMedia(id: string) {
    const { [id]: _, ...rest } = this.media;
    this.media = rest;
    this.update((p) => {
      p.clips = p.clips.filter((c) => c.mediaId !== id);
    });
  }

  get selected(): Clip | undefined {
    return this.project.clips.find((c) => c.id === this.ui.selectedId);
  }

  track(id: string) {
    return this.project.tracks.find((t) => t.id === id);
  }
  firstTrack(kind: TrackKind) {
    return this.project.tracks.find((t) => t.kind === kind);
  }
  trackEnd(trackId: string) {
    let e = 0;
    for (const c of this.project.clips) if (c.trackId === trackId) e = Math.max(e, c.start + c.duration);
    return e;
  }

  // ---------- editing operations ----------

  addMediaToTimeline(mediaId: string, at?: number, trackId?: string) {
    const m = this.media[mediaId];
    if (!m) return;
    let kind: TrackKind = m.kind === 'audio' ? 'audio' : 'video';
    let tid = trackId;
    if (tid) {
      const t = this.track(tid);
      if (!t || !accepts(t.kind, m.kind)) tid = undefined;
    }
    if (!tid) tid = this.firstTrack(kind)?.id;
    if (!tid) return;
    const tr = this.track(tid)!;
    const start = at ?? (tr.kind === 'video' ? this.trackEnd(tid) : this.time);
    const dur = m.kind === 'image' ? 5 : m.duration;
    const clip = makeClip(m.kind, tid, start, dur, { mediaId, name: m.name });
    if (tr.kind === 'overlay') clip.transform.scale = 0.45;
    this.update((p) => {
      if (tr.kind === 'video' && p.magnetic && at !== undefined) {
        // insert into magnetic main track at the drop point
        const others = p.clips.filter((c) => c.trackId === tid).sort((a, b) => a.start - b.start);
        let idx = others.findIndex((c) => at < c.start + c.duration / 2);
        if (idx < 0) idx = others.length;
        clip.start = idx === 0 ? 0 : others[idx - 1].start + others[idx - 1].duration - 0.0001;
        for (let i = idx; i < others.length; i++) {
          const o = p.clips.find((c) => c.id === others[i].id)!;
          o.start += dur;
        }
      } else if (tr.kind !== 'video') {
        clip.start = this.freeSpot(p, tid!, start, dur);
      }
      p.clips.push(clip);
    });
    this.setUI({ selectedId: clip.id });
  }

  /** Find a start time on the track where a clip of `dur` fits, at or after `start`. */
  freeSpot(p: Project, trackId: string, start: number, dur: number, ignore?: string) {
    const list = p.clips.filter((c) => c.trackId === trackId && c.id !== ignore).sort((a, b) => a.start - b.start);
    let s = Math.max(0, start);
    for (const c of list) {
      if (s + dur <= c.start + 1e-4) break;
      if (s < c.start + c.duration - 1e-4) s = c.start + c.duration;
    }
    return s;
  }

  addText(style: Partial<typeof BASE_TEXT> = {}, y = 0.5) {
    let tr = this.firstTrack('text');
    if (!tr) {
      this.update((p) => p.tracks.unshift(newTrack('text')));
      tr = this.firstTrack('text')!;
    }
    const text = { ...BASE_TEXT, ...style };
    const clip = makeClip('text', tr.id, 0, 4, { text, name: text.content });
    clip.transform.y = y;
    clip.transitionOut = { type: 'fade', duration: 0.4 };
    this.update((p) => {
      clip.start = this.freeSpot(p, tr!.id, this.time, 4);
      p.clips.push(clip);
    });
    this.setUI({ selectedId: clip.id, inspectorTab: 'text' });
  }

  addColor(color: string) {
    const tid = this.firstTrack('video')!.id;
    const clip = makeClip('color', tid, this.trackEnd(tid), 3, { color, name: 'Color' });
    this.update((p) => p.clips.push(clip));
    this.setUI({ selectedId: clip.id });
  }

  addTrack(kind: TrackKind) {
    const n = this.project.tracks.filter((t) => t.kind === kind).length + 1;
    this.update((p) => {
      const t = newTrack(kind, n);
      if (kind === 'audio') p.tracks.push(t);
      else if (kind === 'text') p.tracks.unshift(t);
      else {
        const i = p.tracks.findIndex((x) => x.kind === 'video');
        p.tracks.splice(i, 0, t);
      }
    });
  }

  removeTrack(id: string) {
    const t = this.track(id);
    if (!t || t.kind === 'video') return;
    this.update((p) => {
      p.tracks = p.tracks.filter((x) => x.id !== id);
      p.clips = p.clips.filter((c) => c.trackId !== id);
    });
  }

  patchTrack(id: string, patch: Partial<Track>) {
    this.update((p) => Object.assign(p.tracks.find((t) => t.id === id)!, patch));
  }

  patchClip(id: string, fn: (c: Clip) => void, record = true) {
    this.update((p) => {
      const c = p.clips.find((x) => x.id === id);
      if (c) fn(c);
    }, record);
  }

  /** Change transform; when the clip has keyframes, writes into a keyframe at the playhead. */
  setTransform(id: string, patch: Partial<Transform>, record = true) {
    const t = this.time;
    this.patchClip(
      id,
      (c) => {
        if (c.keyframes.length) {
          const lt = clamp(t - c.start, 0, c.duration);
          const tol = 0.5 / this.project.fps;
          let k = c.keyframes.find((k) => Math.abs(k.t - lt) < tol);
          if (!k) {
            k = { ...transformAt(c, t), t: lt };
            c.keyframes.push(k);
            c.keyframes.sort((a, b) => a.t - b.t);
          }
          Object.assign(k, patch);
        } else Object.assign(c.transform, patch);
      },
      record
    );
  }

  toggleKeyframe(id: string) {
    const t = this.time;
    this.patchClip(id, (c) => {
      const lt = clamp(t - c.start, 0, c.duration);
      const tol = 0.5 / this.project.fps;
      const i = c.keyframes.findIndex((k) => Math.abs(k.t - lt) < tol);
      if (i >= 0) c.keyframes.splice(i, 1);
      else {
        c.keyframes.push({ ...transformAt(c, t), t: lt });
        c.keyframes.sort((a, b) => a.t - b.t);
      }
    });
  }

  split(id?: string) {
    const t = this.time;
    let target = id ? this.project.clips.find((c) => c.id === id) : this.selected;
    if (!target || t <= target.start + 0.02 || t >= target.start + target.duration - 0.02) {
      const main = this.firstTrack('video')!;
      target = this.project.clips.find((c) => c.trackId === main.id && t > c.start + 0.02 && t < c.start + c.duration - 0.02);
    }
    if (!target) return this.toast('Move the playhead over a clip to split');
    const tid = target.id;
    const right = { ...structuredClone(target), id: uid('clp') };
    this.update((p) => {
      const c = p.clips.find((x) => x.id === tid)!;
      const leftDur = t - c.start;
      right.start = t;
      right.duration = c.duration - leftDur;
      right.in = c.in + leftDur * c.speed;
      right.keyframes = c.keyframes.filter((k) => k.t >= leftDur).map((k) => ({ ...k, t: k.t - leftDur }));
      right.transitionIn = { type: 'none', duration: 0.5 };
      c.keyframes = c.keyframes.filter((k) => k.t <= leftDur);
      c.duration = leftDur;
      c.transitionOut = { type: 'none', duration: 0.5 };
      c.audioFadeOut = 0;
      right.audioFadeIn = 0;
      p.clips.push(right);
    });
    this.setUI({ selectedId: right.id });
  }

  deleteSelected() {
    const id = this.ui.selectedId;
    if (!id) return;
    this.update((p) => {
      p.clips = p.clips.filter((c) => c.id !== id);
    });
    this.setUI({ selectedId: null });
  }

  duplicateSelected() {
    const c = this.selected;
    if (!c) return;
    const copy: Clip = { ...structuredClone(c), id: uid('clp') };
    this.update((p) => {
      const tr = p.tracks.find((t) => t.id === c.trackId)!;
      if (tr.kind === 'video' && p.magnetic) {
        copy.start = c.start + c.duration - 0.0001;
        p.clips.forEach((o) => {
          if (o.trackId === c.trackId && o.start > c.start) o.start += c.duration;
        });
      } else copy.start = this.freeSpot(p, c.trackId, c.start + c.duration, c.duration);
      p.clips.push(copy);
    });
    this.setUI({ selectedId: copy.id });
  }

  setSpeed(id: string, speed: number) {
    this.patchClip(id, (c) => {
      const span = c.duration * c.speed;
      c.speed = speed;
      c.duration = span / speed;
    });
  }

  toggleMarker() {
    const t = Math.round(this.time * this.project.fps) / this.project.fps;
    this.update((p) => {
      const i = p.markers.findIndex((m) => Math.abs(m - t) < 0.05);
      if (i >= 0) p.markers.splice(i, 1);
      else p.markers.push(t);
      p.markers.sort((a, b) => a - b);
    });
  }

  mediaDuration(c: Clip) {
    if (!c.mediaId) return Infinity;
    const m = this.media[c.mediaId];
    if (!m || m.kind === 'image') return Infinity;
    return m.duration;
  }
}

export function accepts(track: TrackKind, kind: ClipKind | 'audio' | 'video' | 'image') {
  if (track === 'audio') return kind === 'audio';
  if (track === 'text') return kind === 'text';
  return kind === 'video' || kind === 'image' || kind === 'color';
}

/** Keep the main track gap free, like a magnetic timeline. */
export function packMain(p: Project) {
  const main = p.tracks.find((t) => t.kind === 'video');
  if (!main) return;
  const list = p.clips.filter((c) => c.trackId === main.id).sort((a, b) => a.start - b.start);
  let t = 0;
  for (const c of list) {
    c.start = t;
    t += c.duration;
  }
}

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

export function transformAt(c: Clip, time: number): Transform {
  const ks = c.keyframes;
  if (!ks.length) return { ...c.transform };
  const lt = time - c.start;
  if (lt <= ks[0].t) return pick(ks[0]);
  const last = ks[ks.length - 1];
  if (lt >= last.t) return pick(last);
  for (let i = 0; i < ks.length - 1; i++) {
    const a = ks[i];
    const b = ks[i + 1];
    if (lt >= a.t && lt <= b.t) {
      const f = ease((lt - a.t) / Math.max(1e-6, b.t - a.t));
      return {
        x: a.x + (b.x - a.x) * f,
        y: a.y + (b.y - a.y) * f,
        scale: a.scale + (b.scale - a.scale) * f,
        rotation: a.rotation + (b.rotation - a.rotation) * f,
        opacity: a.opacity + (b.opacity - a.opacity) * f,
      };
    }
  }
  return pick(last);
}
const pick = (k: Keyframe): Transform => ({ x: k.x, y: k.y, scale: k.scale, rotation: k.rotation, opacity: k.opacity });

export const store = new Store();
(window as any).__cxm = store;

export function useStore<T>(sel: (s: Store) => T): T {
  useSyncExternalStore(store.subscribe, () => store.version);
  return sel(store);
}

export function useTime(): number {
  return useSyncExternalStore(store.subscribeTime, () => store.time);
}
