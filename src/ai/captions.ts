// AI auto captions: mixes the timeline audio, transcribes it with Whisper and builds styled caption clips.
import { makeClip, newTrack, store } from '../core/store';
import { BASE_TEXT } from '../core/presets';
import type { TextStyle } from '../core/types';
import { speechSamples } from '../engine/mixdown';

export const CAPTION_MODELS = [
  { id: 'Xenova/whisper-tiny', name: 'Fast', size: '40 MB' },
  { id: 'Xenova/whisper-base', name: 'Balanced', size: '80 MB' },
  { id: 'Xenova/whisper-small', name: 'Accurate', size: '250 MB' },
];

export const CAPTION_LANGUAGES: [string, string][] = [
  ['', 'Detect automatically'],
  ['english', 'English'],
  ['sinhala', 'Sinhala'],
  ['tamil', 'Tamil'],
  ['hindi', 'Hindi'],
  ['spanish', 'Spanish'],
  ['french', 'French'],
  ['german', 'German'],
  ['portuguese', 'Portuguese'],
  ['arabic', 'Arabic'],
  ['chinese', 'Chinese'],
  ['japanese', 'Japanese'],
  ['korean', 'Korean'],
  ['russian', 'Russian'],
  ['italian', 'Italian'],
  ['indonesian', 'Indonesian'],
  ['turkish', 'Turkish'],
];

export interface CaptionStyle {
  id: string;
  name: string;
  style: Partial<TextStyle>;
  y: number;
}

export const CAPTION_STYLES: CaptionStyle[] = [
  { id: 'clean', name: 'Clean', y: 0.82, style: { size: 64, weight: 800, shadow: true, highlight: '#ffd166' } },
  { id: 'bold', name: 'Bold Pop', y: 0.72, style: { size: 86, weight: 900, stroke: '#000000', strokeWidth: 6, shadow: false, highlight: '#f149a7', anim: 'pop' } },
  { id: 'box', name: 'Boxed', y: 0.84, style: { size: 56, weight: 700, background: 'rgba(0,0,0,0.65)', shadow: false, highlight: '#00e5ff' } },
  { id: 'plain', name: 'Plain', y: 0.86, style: { size: 54, weight: 600, shadow: true, highlight: '' } },
];

export interface Word {
  w: string;
  s: number;
  e: number;
}

/** Group words into short readable caption lines. */
export function groupWords(words: Word[], maxWords = 6, maxDur = 3): Word[][] {
  const lines: Word[][] = [];
  let cur: Word[] = [];
  for (const w of words) {
    const first = cur[0];
    const breakHere = cur.length >= maxWords || (first && w.e - first.s > maxDur) || (cur.length && w.s - cur[cur.length - 1].e > 0.8);
    if (breakHere) {
      lines.push(cur);
      cur = [];
    }
    cur.push(w);
    if (/[.!?]$/.test(w.w)) {
      lines.push(cur);
      cur = [];
    }
  }
  if (cur.length) lines.push(cur);
  return lines;
}

/** Turn word timings into caption clips on a new captions track. */
export function buildCaptionClips(words: Word[], styleId: string) {
  const st = CAPTION_STYLES.find((s) => s.id === styleId) || CAPTION_STYLES[0];
  const lines = groupWords(words.filter((w) => w.w.trim()));
  if (!lines.length) return 0;
  const track = newTrack('text');
  track.name = 'Captions';
  store.update((p) => {
    p.tracks.unshift(track);
    for (const line of lines) {
      const s = line[0].s;
      const e = Math.max(line[line.length - 1].e, s + 0.4);
      const content = line.map((w) => w.w.trim()).join(' ');
      const text: TextStyle = { ...BASE_TEXT, anim: 'none', ...st.style, content, words: line.map((w) => ({ w: w.w.trim(), s: w.s - s, e: w.e - s })) };
      const clip = makeClip('text', track.id, s, e - s, { text, name: content });
      clip.transform.y = st.y;
      p.clips.push(clip);
    }
  });
  return lines.length;
}

let worker: Worker | null = null;

export async function autoCaptions(
  opts: { model: string; language: string; style: string },
  onStatus: (text: string, progress?: number) => void
): Promise<number> {
  const dur = store.duration();
  if (dur <= 0) throw new Error('Add a video or audio clip with speech first');
  onStatus('Preparing audio...');
  const audio = await speechSamples(0, dur);
  let loud = 0;
  for (let i = 0; i < audio.length; i += 160) loud = Math.max(loud, Math.abs(audio[i]));
  if (loud < 0.01) throw new Error('No sound found on the timeline');

  if (!worker) worker = new Worker(new URL('./whisper.worker.ts', import.meta.url), { type: 'module' });
  const files = new Map<string, [number, number]>();
  const result: { chunks: { text: string; timestamp: [number, number | null] }[] } = await new Promise((resolve, reject) => {
    worker!.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'progress') {
        files.set(m.file, [m.loaded, m.total]);
        let a = 0,
          b = 0;
        files.forEach(([l, t]) => ((a += l), (b += t)));
        onStatus('Downloading the speech model (first time only)...', b ? a / b : 0);
      } else if (m.type === 'status') onStatus(m.text);
      else if (m.type === 'done') resolve(m);
      else if (m.type === 'error') reject(new Error(m.message));
    };
    worker!.onerror = (e) => reject(new Error(e.message || 'Speech engine failed to start'));
    worker!.postMessage({ audio, model: opts.model, language: opts.language || null });
  });
  // Whisper can stretch the final word to the end of its 30 s window, so keep every word short and inside the audio
  const words: Word[] = result.chunks.map((c) => {
    const s = Math.min(c.timestamp[0], dur);
    const e = Math.min(c.timestamp[1] ?? s + 0.4, s + 1.5, dur);
    return { w: c.text, s, e: Math.max(e, s + 0.15) };
  });
  const n = buildCaptionClips(words, opts.style);
  if (!n) throw new Error('No speech was recognised');
  return n;
}

(window as any).__cxmCaptions = { buildCaptionClips, groupWords };
