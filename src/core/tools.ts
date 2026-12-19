// Voiceover recording, freeze frame, beat markers and audio export.
import { store } from './store';
import { importFile } from './media';
import { engine } from '../engine/renderer';
import { detectBeats, encodeWav, renderMix } from '../engine/mixdown';
import { saveBlob } from '../engine/platform';

// ---------- voiceover ----------
let rec: { recorder: MediaRecorder; stream: MediaStream; chunks: Blob[]; at: number; began: number } | null = null;

export const isRecording = () => !!rec;

export async function startVoiceover() {
  if (rec) return;
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('This device does not allow microphone recording');
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  const mime = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg'].find((m) => MediaRecorder.isTypeSupported(m)) || '';
  const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  rec = { recorder, stream, chunks, at: store.time, began: performance.now() };
  recorder.start(250);
  // play the edit so you can narrate over it
  if (store.duration() > 0 && store.time < store.duration() - 0.1) engine.play();
  store.setUI({ recording: true });
}

export async function stopVoiceover() {
  const r = rec;
  if (!r) return;
  rec = null;
  const stoppedAt = performance.now();
  engine.pause();
  await new Promise<void>((res) => {
    r.recorder.onstop = () => res();
    r.recorder.stop();
  });
  r.stream.getTracks().forEach((t) => t.stop());
  store.setUI({ recording: false });
  const type = r.recorder.mimeType || 'audio/webm';
  const ext = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm';
  const n = Object.values(store.media).filter((m) => m.name.startsWith('Voiceover')).length + 1;
  const file = new File(r.chunks, `Voiceover ${n}.${ext}`, { type });
  const item = await importFile(file);
  if (!item) return;
  // MediaRecorder files often report no duration until they are read fully
  const elapsed = (stoppedAt - r.began) / 1000;
  let dur = item.duration;
  if (!isFinite(dur) || dur <= 0 || dur > elapsed + 5) dur = Math.max(0.3, elapsed);
  store.patchMedia(item.id, { duration: dur });
  let track = store.project.tracks.find((t) => t.kind === 'audio' && t.name.startsWith('Voice'));
  if (!track) {
    store.addTrack('audio');
    track = store.project.tracks.filter((t) => t.kind === 'audio').at(-1)!;
    store.patchTrack(track.id, { name: 'Voiceover' });
  }
  store.addMediaToTimeline(item.id, r.at, track.id);
  const c = store.project.clips.find((x) => x.mediaId === item.id);
  if (c) store.patchClip(c.id, (x) => ((x.duration = dur), (x.audioFx.enhance = true)), false);
  store.toast('Voiceover added');
}

(window as any).__cxmVoice = { start: startVoiceover, stop: stopVoiceover };

// ---------- freeze frame ----------
export async function freezeFrame() {
  const t = store.time;
  const main = store.firstTrack('video')!;
  const c =
    (store.selected && store.selected.kind === 'video' && t >= store.selected.start && t < store.selected.start + store.selected.duration ? store.selected : undefined) ||
    store.project.clips.find((x) => x.trackId === main.id && x.kind === 'video' && t >= x.start && t < x.start + x.duration);
  if (!c) return store.toast('Move the playhead over a video clip');
  const v = engine.videoFor(c.id);
  if (!v || v.readyState < 2) return store.toast('Video is still loading, try again');
  const cv = document.createElement('canvas');
  cv.width = v.videoWidth;
  cv.height = v.videoHeight;
  cv.getContext('2d')!.drawImage(v, 0, 0);
  const blob: Blob = await new Promise((r) => cv.toBlob((b) => r(b!), 'image/jpeg', 0.95));
  const item = await importFile(new File([blob], `Freeze ${t.toFixed(2)}s.jpg`, { type: 'image/jpeg' }));
  if (!item) return;
  const before = store.project.clips.length;
  if (t > c.start + 0.05 && t < c.start + c.duration - 0.05) store.split(c.id);
  store.addMediaToTimeline(item.id, t, c.trackId);
  const f = store.project.clips.find((x) => x.mediaId === item.id);
  if (f) store.patchClip(f.id, (x) => ((x.duration = 2), (x.filters = { ...c.filters }), (x.look = c.look), (x.fit = c.fit), (x.transform = { ...c.transform })));
  void before;
  store.toast('Freeze frame added');
}

// ---------- beats ----------
export async function beatMarkers(clipId: string) {
  const beats = await detectBeats(clipId);
  if (!beats.length) return store.toast('No clear beats found in this clip');
  store.update((p) => {
    const set = new Set(p.markers.map((m) => m.toFixed(2)));
    for (const b of beats) if (!set.has(b.toFixed(2))) p.markers.push(b);
    p.markers.sort((a, b) => a - b);
  });
  store.toast(`${beats.length} beat markers added. Clips now snap to the beat.`);
  return beats.length;
}

// ---------- audio export ----------
export async function exportAudioWav() {
  const d = store.duration();
  if (d <= 0) return store.toast('Nothing to export yet');
  const buf = await renderMix(48000, 2, 0, d, true);
  const name = (store.project.name || 'Audio').replace(/[^\p{L}\p{N} _.]/gu, '').trim() || 'Audio';
  return saveBlob(encodeWav(buf), `${name} audio.wav`);
}

(window as any).__cxmTools = { freezeFrame, beatMarkers, exportAudioWav };
