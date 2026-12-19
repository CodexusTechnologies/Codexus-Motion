// Offline audio mix of the whole timeline. Used for AI captions and for exporting audio files.
import { store } from '../core/store';
import { buildFxChain } from './audiofx';

const decoded = new Map<string, Promise<AudioBuffer | null>>();

export function decodeMedia(mediaId: string): Promise<AudioBuffer | null> {
  const m = store.media[mediaId];
  if (!m || !m.url || m.kind === 'image') return Promise.resolve(null);
  const key = `${mediaId}:${m.url}`;
  if (!decoded.has(key)) {
    decoded.set(
      key,
      (async () => {
        try {
          const data = await (await fetch(m.url)).arrayBuffer();
          const AC = window.AudioContext || (window as any).webkitAudioContext;
          const ctx = new AC();
          const buf = await ctx.decodeAudioData(data);
          ctx.close();
          return buf;
        } catch {
          return null;
        }
      })()
    );
  }
  return decoded.get(key)!;
}

/** Render every audible clip between `from` and `to` (timeline seconds). */
export async function renderMix(sampleRate: number, channels: number, from = 0, to = store.duration(), withFx = true): Promise<AudioBuffer> {
  const p = store.project;
  const len = Math.max(1, Math.ceil((to - from) * sampleRate));
  const ctx = new OfflineAudioContext(channels, len, sampleRate);
  for (const c of p.clips) {
    if ((c.kind !== 'video' && c.kind !== 'audio') || !c.mediaId || c.muted) continue;
    const tr = p.tracks.find((t) => t.id === c.trackId);
    if (tr?.muted) continue;
    const end = c.start + c.duration;
    if (end <= from || c.start >= to) continue;
    const buf = await decodeMedia(c.mediaId);
    if (!buf) continue;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = c.speed;
    const gain = ctx.createGain();
    const t0 = Math.max(0, c.start - from);
    const skip = Math.max(0, from - c.start);
    const playDur = Math.min(end, to) - Math.max(c.start, from);
    // volume with fades
    const g = gain.gain;
    g.setValueAtTime(c.volume, 0);
    if (c.audioFadeIn > 0) {
      const fs = c.start - from;
      g.setValueAtTime(fs >= 0 ? 0 : c.volume * Math.min(1, -fs / c.audioFadeIn), Math.max(0, fs));
      g.linearRampToValueAtTime(c.volume, Math.max(0, fs + c.audioFadeIn));
    }
    if (c.audioFadeOut > 0) {
      const fe = end - from;
      g.setValueAtTime(c.volume, Math.max(0, fe - c.audioFadeOut));
      g.linearRampToValueAtTime(0, Math.max(0, fe));
    }
    src.connect(gain);
    if (withFx && (c.audioFx.enhance || c.audioFx.denoise || c.audioFx.preset !== 'none')) {
      const chain = buildFxChain(ctx, c.audioFx);
      gain.connect(chain.input);
      chain.output.connect(ctx.destination);
    } else gain.connect(ctx.destination);
    src.start(t0, c.in + skip * c.speed, playDur * c.speed);
  }
  return ctx.startRendering();
}

/** Mono 16 kHz samples for speech recognition. */
export async function speechSamples(from = 0, to = store.duration()) {
  const buf = await renderMix(16000, 1, from, to, false);
  return buf.getChannelData(0);
}

export function encodeWav(buf: AudioBuffer): Blob {
  const ch = buf.numberOfChannels;
  const n = buf.length;
  const out = new DataView(new ArrayBuffer(44 + n * ch * 2));
  const w = (o: number, s: string) => [...s].forEach((c, i) => out.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF');
  out.setUint32(4, 36 + n * ch * 2, true);
  w(8, 'WAVE');
  w(12, 'fmt ');
  out.setUint32(16, 16, true);
  out.setUint16(20, 1, true);
  out.setUint16(22, ch, true);
  out.setUint32(24, buf.sampleRate, true);
  out.setUint32(28, buf.sampleRate * ch * 2, true);
  out.setUint16(32, ch * 2, true);
  out.setUint16(34, 16, true);
  w(36, 'data');
  out.setUint32(40, n * ch * 2, true);
  const data = Array.from({ length: ch }, (_, i) => buf.getChannelData(i));
  let o = 44;
  for (let i = 0; i < n; i++)
    for (let c = 0; c < ch; c++) {
      const s = Math.max(-1, Math.min(1, data[c][i]));
      out.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      o += 2;
    }
  return new Blob([out.buffer], { type: 'audio/wav' });
}

/** Beat and onset detection on a clip's audio. Returns timeline times. */
export async function detectBeats(clipId: string): Promise<number[]> {
  const c = store.project.clips.find((x) => x.id === clipId);
  if (!c?.mediaId) return [];
  const buf = await decodeMedia(c.mediaId);
  if (!buf) return [];
  const data = buf.getChannelData(0);
  const sr = buf.sampleRate;
  const hop = Math.round(sr / 100); // 10 ms frames
  const energy: number[] = [];
  for (let i = 0; i + hop < data.length; i += hop) {
    let e = 0;
    for (let j = i; j < i + hop; j++) e += data[j] * data[j];
    energy.push(Math.sqrt(e / hop));
  }
  // spectral flux on the energy envelope
  const flux = energy.map((e, i) => Math.max(0, e - (energy[i - 1] ?? e)));
  const beats: number[] = [];
  const win = 50; // 0.5 s window for the adaptive threshold
  let last = -1;
  for (let i = 1; i < flux.length - 1; i++) {
    let sum = 0;
    let cnt = 0;
    for (let j = Math.max(0, i - win); j < Math.min(flux.length, i + win); j++) {
      sum += flux[j];
      cnt++;
    }
    const thr = (sum / cnt) * 2.2 + 0.002;
    if (flux[i] > thr && flux[i] >= flux[i - 1] && flux[i] >= flux[i + 1] && i - last > 22) {
      beats.push(i / 100);
      last = i;
    }
  }
  const out: number[] = [];
  for (const b of beats) {
    if (b < c.in || b > c.in + c.duration * c.speed) continue;
    out.push(+(c.start + (b - c.in) / c.speed).toFixed(3));
  }
  return out;
}

(window as any).__cxmMix = { renderMix, detectBeats, encodeWav };
