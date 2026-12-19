// Video export: renders the timeline into an offscreen canvas and records it with the audio mix.
import { store } from '../core/store';
import { engine } from './renderer';
import { saveBlob } from './platform';

export interface ExportFormat {
  id: string;
  label: string;
  mime: string;
  ext: string;
}

const CANDIDATES: ExportFormat[] = [
  // avc3 keeps codec settings in the stream, which Chrome needs for stable MP4 recording
  { id: 'mp4avc3', label: 'MP4 (H.264)', mime: 'video/mp4;codecs=avc3.640028,mp4a.40.2', ext: 'mp4' },
  { id: 'mp4avc3o', label: 'MP4 (H.264)', mime: 'video/mp4;codecs=avc3.640028,opus', ext: 'mp4' },
  { id: 'mp4avc3b', label: 'MP4 (H.264)', mime: 'video/mp4;codecs=avc3.42E01F,mp4a.40.2', ext: 'mp4' },
  { id: 'mp4h264', label: 'MP4 (H.264)', mime: 'video/mp4;codecs=avc1.640028,mp4a.40.2', ext: 'mp4' },
  { id: 'mp4h264b', label: 'MP4 (H.264)', mime: 'video/mp4;codecs=avc1.4d0028,mp4a.40.2', ext: 'mp4' },
  { id: 'mp4h264c', label: 'MP4 (H.264)', mime: 'video/mp4;codecs=avc1.42E01F,mp4a.40.2', ext: 'mp4' },
  { id: 'mp4h264d', label: 'MP4 (H.264)', mime: 'video/mp4;codecs=avc1,mp4a.40.2', ext: 'mp4' },
  { id: 'mp4h264o', label: 'MP4 (H.264)', mime: 'video/mp4;codecs=avc1.640028,opus', ext: 'mp4' },
  { id: 'mp4h264o2', label: 'MP4 (H.264)', mime: 'video/mp4;codecs=avc1.42E01F,opus', ext: 'mp4' },
  { id: 'mp4', label: 'MP4', mime: 'video/mp4', ext: 'mp4' },
  { id: 'webm9', label: 'WebM (VP9)', mime: 'video/webm;codecs=vp9,opus', ext: 'webm' },
  { id: 'webm8', label: 'WebM (VP8)', mime: 'video/webm;codecs=vp8,opus', ext: 'webm' },
  { id: 'webm', label: 'WebM', mime: 'video/webm', ext: 'webm' },
];

export function supportedFormats(): ExportFormat[] {
  if (typeof MediaRecorder === 'undefined') return [];
  const list = CANDIDATES.filter((f) => MediaRecorder.isTypeSupported(f.mime));
  // keep one entry per container
  const seen = new Set<string>();
  return list.filter((f) => (seen.has(f.ext) ? false : (seen.add(f.ext), true)));
}

export const RESOLUTIONS = [
  { id: 480, label: '480p' },
  { id: 720, label: '720p HD' },
  { id: 1080, label: '1080p Full HD' },
  { id: 1440, label: '2K' },
  { id: 2160, label: '4K Ultra HD' },
];

export const QUALITY = [
  { id: 'standard', label: 'Standard', factor: 0.07 },
  { id: 'high', label: 'High', factor: 0.12 },
  { id: 'ultra', label: 'Ultra', factor: 0.2 },
];

export interface ExportOptions {
  resolution: number; // short side
  fps: number;
  quality: string;
  format: ExportFormat;
}

export function outputSize(res: number) {
  const { width, height } = store.project;
  const short = Math.min(width, height);
  const k = res / short;
  const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
  return { w: even(width * k), h: even(height * k) };
}

export function bitrate(opts: ExportOptions) {
  const { w, h } = outputSize(opts.resolution);
  const q = QUALITY.find((x) => x.id === opts.quality) || QUALITY[1];
  return Math.round(w * h * opts.fps * q.factor);
}

let active: { recorder: MediaRecorder; cancel: boolean } | null = null;

export async function runExport(opts: ExportOptions, onProgress: (p: number) => void): Promise<string> {
  const total = store.duration();
  if (total <= 0) throw new Error('Add some clips to the timeline first');
  engine.pause();
  engine.ensureAudio();
  const { w, h } = outputSize(opts.resolution);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const video = canvas.captureStream(opts.fps);
  const tracks = [...video.getVideoTracks()];
  const audioTrack = engine.recordDest?.stream.getAudioTracks()[0];
  if (audioTrack) tracks.push(audioTrack);
  const stream = new MediaStream(tracks);
  const recorder = new MediaRecorder(stream, {
    mimeType: opts.format.mime,
    videoBitsPerSecond: bitrate(opts),
    audioBitsPerSecond: 192_000,
  });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  active = { recorder, cancel: false };

  store.setTime(0);
  engine.exportTarget = { ctx, w, h };
  if (engine.monitor) engine.monitor.gain.value = 0;
  // give decoders a moment to seek to the first frame
  await new Promise((r) => setTimeout(r, 450));

  return new Promise((resolve, reject) => {
    const finish = () => {
      engine.onFrame = null;
      engine.onEnded = null;
      engine.exportTarget = null;
      if (engine.monitor) engine.monitor.gain.value = 1;
    };
    recorder.onstop = async () => {
      finish();
      if (active?.cancel) {
        active = null;
        return reject(new Error('Export cancelled'));
      }
      active = null;
      const blob = new Blob(chunks, { type: opts.format.mime.split(';')[0] });
      const safe = store.project.name.replace(/[^\p{L}\p{N} _.]/gu, '').trim() || 'Codexus Motion';
      const msg = await saveBlob(blob, `${safe} ${opts.resolution}p.${opts.format.ext}`);
      resolve(msg);
    };
    engine.onFrame = (t) => onProgress(Math.min(1, t / total));
    engine.onEnded = () => setTimeout(() => recorder.state !== 'inactive' && recorder.stop(), 200);
    recorder.start(500);
    engine.play();
  });
}

export function cancelExport() {
  if (!active) return;
  active.cancel = true;
  engine.pause();
  active.recorder.stop();
}

export async function exportSnapshot() {
  const { w, h } = outputSize(Math.min(store.project.width, store.project.height));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  engine.draw(c.getContext('2d')!, w, h, store.time, store.project);
  const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), 'image/png'));
  return saveBlob(blob, `${store.project.name || 'Frame'} frame.png`);
}

(window as any).__cxmExporter = { supportedFormats, runExport, exportSnapshot, cancelExport };
