import { useEffect, useRef } from 'react';
import * as mediaMod from '../core/media';
import { exportSnapshot } from '../engine/exporter';
import { freezeFrame, startVoiceover, stopVoiceover } from '../core/tools';
import { accepts, store, useStore, useTime, PEAKS_PER_SEC } from '../core/store';
import type { Clip, Track } from '../core/types';
import { clamp, formatShort } from '../core/utils';
import { engine } from '../engine/renderer';
import { Icon } from './icons';

const HEAD_W = 112;
const ROW_H: Record<string, number> = { video: 64, overlay: 48, text: 38, audio: 46 };

export function TimelineToolbar() {
  const sel = useStore((s) => s.ui.selectedId);
  const snap = useStore((s) => s.ui.snap);
  const magnetic = useStore((s) => s.project.magnetic);
  const pps = useStore((s) => s.ui.pps);
  const recording = useStore((s) => s.ui.recording);
  return (
    <div className="tl-toolbar">
      <button className="icon" title="Split at playhead (S)" onClick={() => store.split()}>
        <Icon name="split" />
      </button>
      <button className="icon" title="Delete (Del)" disabled={!sel} onClick={() => store.deleteSelected()}>
        <Icon name="trash" />
      </button>
      <button className="icon" title="Duplicate (Ctrl+D)" disabled={!sel} onClick={() => store.duplicateSelected()}>
        <Icon name="copy" />
      </button>
      <button className="icon" title="Add or remove marker (M)" onClick={() => store.toggleMarker()}>
        <Icon name="marker" />
      </button>
      <button className="icon" title="Keyframe at playhead (K)" disabled={!sel} onClick={() => sel && store.toggleKeyframe(sel)}>
        <Icon name="diamond" />
      </button>
      <button className="icon" title="Freeze frame" onClick={() => freezeFrame()}>
        <Icon name="freeze" />
      </button>
      <button
        className={`icon ${recording ? 'rec' : ''}`}
        title={recording ? 'Stop voiceover' : 'Record voiceover'}
        onClick={async () => {
          try {
            recording ? await stopVoiceover() : await startVoiceover();
          } catch (e: any) {
            store.toast(e?.message || 'Microphone not available');
          }
        }}
      >
        <Icon name="mic" />
      </button>
      <button className="icon hide-sm" title="Save current frame as PNG" onClick={async () => store.toast(await exportSnapshot())}>
        <Icon name="camera" />
      </button>
      <span className="sep" />
      <button className={`icon ${magnetic ? 'on' : ''}`} title="Magnetic main track" onClick={() => store.update((p) => (p.magnetic = !p.magnetic))}>
        <Icon name="magnet" />
      </button>
      <button className={`chip ${snap ? 'on' : ''}`} title="Snap to edges, playhead and markers" onClick={() => store.setUI({ snap: !snap })}>
        Snap
      </button>
      <div className="spacer" />
      <div className="addtrack hide-sm">
        <span>Add track</span>
        <button onClick={() => store.addTrack('overlay')}>Overlay</button>
        <button onClick={() => store.addTrack('text')}>Text</button>
        <button onClick={() => store.addTrack('audio')}>Audio</button>
      </div>
      <button className="icon" title="Zoom out" onClick={() => store.setUI({ pps: clamp(pps / 1.4, 4, 400) })}>
        <Icon name="zoomOut" />
      </button>
      <input
        className="zoom"
        type="range"
        min={Math.log(4)}
        max={Math.log(400)}
        step={0.01}
        value={Math.log(pps)}
        onChange={(e) => store.setUI({ pps: Math.exp(parseFloat(e.target.value)) })}
        aria-label="Timeline zoom"
      />
      <button className="icon" title="Zoom in" onClick={() => store.setUI({ pps: clamp(pps * 1.4, 4, 400) })}>
        <Icon name="zoomIn" />
      </button>
    </div>
  );
}

export function Timeline() {
  const tracks = useStore((s) => s.project.tracks);
  const clips = useStore((s) => s.project.clips);
  const markers = useStore((s) => s.project.markers);
  const pps = useStore((s) => s.ui.pps);
  const dur = useStore((s) => s.duration());
  const scroller = useRef<HTMLDivElement>(null);
  const width = Math.max((dur + 30) * pps, 800);

  // ctrl + wheel zoom, keeping the playhead in view
  useEffect(() => {
    const el = scroller.current!;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const k = e.deltaY > 0 ? 1 / 1.15 : 1.15;
      store.setUI({ pps: clamp(store.ui.pps * k, 4, 400) });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // auto scroll while playing
  const t = useTime();
  useEffect(() => {
    const el = scroller.current;
    if (!el || !store.ui.playing) return;
    const x = HEAD_W + t * pps;
    if (x > el.scrollLeft + el.clientWidth - 60) el.scrollLeft = x - HEAD_W - 40;
  }, [t, pps]);

  const seekFromEvent = (e: React.PointerEvent) => {
    const el = scroller.current!;
    const rect = el.getBoundingClientRect();
    const go = (cx: number) => {
      const x = cx - rect.left + el.scrollLeft - HEAD_W;
      let tt = Math.max(0, x / store.ui.pps);
      if (store.ui.snap) tt = snapTime(tt, null, 6 / store.ui.pps);
      store.setTime(tt);
    };
    go(e.clientX);
    if (store.ui.playing) engine.pause();
    const move = (ev: PointerEvent) => go(ev.clientX);
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  return (
    <div className="timeline" ref={scroller}>
      <div className="tl-inner" style={{ width: width + HEAD_W }}>
        <div className="ruler" onPointerDown={seekFromEvent}>
          <div className="ruler-head">
            <Icon name="layers" size={14} /> Tracks
          </div>
          <Ruler pps={pps} width={width} />
          {markers.map((m) => (
            <i key={m} className="mk" style={{ left: HEAD_W + m * pps }} title={`Marker ${formatShort(m)}`} />
          ))}
        </div>
        {tracks.map((tr) => (
          <TrackRow key={tr.id} track={tr} clips={clips.filter((c) => c.trackId === tr.id)} pps={pps} />
        ))}
        {clips.length === 0 && (
          <div className="tl-empty" style={{ left: HEAD_W + 20 }}>
            Import media and tap it, or drag files from the library onto a track.
          </div>
        )}
        <Playhead pps={pps} onPointerDown={seekFromEvent} />
      </div>
    </div>
  );
}

function Ruler({ pps, width }: { pps: number; width: number }) {
  const steps = [0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300];
  const major = steps.find((s) => s * pps >= 70) || 600;
  const minor = major / 5;
  const ticks = [];
  for (let i = 0; i * minor * pps < width; i++) {
    const t = Math.round(i * minor * 1000) / 1000;
    const isMajor = i % 5 === 0;
    ticks.push(
      <i key={t.toFixed(3)} className={isMajor ? 'maj' : ''} style={{ left: HEAD_W + t * pps }}>
        {isMajor && <span>{major < 1 ? `${formatShort(t)}.${Math.round((t % 1) * 10) % 10}` : formatShort(t)}</span>}
      </i>
    );
  }
  return <div className="ticks">{ticks}</div>;
}

function Playhead({ pps, onPointerDown }: { pps: number; onPointerDown: (e: React.PointerEvent) => void }) {
  const t = useTime();
  return (
    <div className="playhead" style={{ transform: `translateX(${HEAD_W + t * pps}px)` }}>
      <b onPointerDown={onPointerDown} />
    </div>
  );
}

function TrackRow({ track, clips, pps }: { track: Track; clips: Clip[]; pps: number }) {
  const h = ROW_H[track.kind];
  return (
    <div className={`track k-${track.kind} ${track.hidden ? 'hidden' : ''} ${track.locked ? 'locked' : ''}`} style={{ height: h }} data-track={track.id}>
      <div className="thead">
        <span className="tname">{track.name}</span>
        <div className="tbtn">
          {track.kind !== 'text' && (
            <button title={track.muted ? 'Unmute' : 'Mute'} onClick={() => store.patchTrack(track.id, { muted: !track.muted })}>
              <Icon name={track.muted ? 'mute' : 'volume'} size={13} />
            </button>
          )}
          {track.kind !== 'audio' && (
            <button title={track.hidden ? 'Show' : 'Hide'} onClick={() => store.patchTrack(track.id, { hidden: !track.hidden })}>
              <Icon name={track.hidden ? 'eyeOff' : 'eye'} size={13} />
            </button>
          )}
          <button title={track.locked ? 'Unlock' : 'Lock'} onClick={() => store.patchTrack(track.id, { locked: !track.locked })}>
            <Icon name={track.locked ? 'lock' : 'unlock'} size={13} />
          </button>
          {track.kind !== 'video' && (
            <button title="Remove track" onClick={() => confirm(`Remove ${track.name}?`) && store.removeTrack(track.id)}>
              <Icon name="close" size={13} />
            </button>
          )}
        </div>
      </div>
      <div
        className="lane"
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('text/cxm-media') || e.dataTransfer.types.includes('Files')) e.preventDefault();
        }}
        onDrop={async (e) => {
          e.preventDefault();
          const rect = e.currentTarget.getBoundingClientRect();
          const at = Math.max(0, (e.clientX - rect.left) / pps);
          const id = e.dataTransfer.getData('text/cxm-media');
          if (id) store.addMediaToTimeline(id, at, track.id);
          else if (e.dataTransfer.files.length) {
            const { importFile } = mediaMod;
            for (const f of Array.from(e.dataTransfer.files)) {
              const m = await importFile(f);
              if (m) store.addMediaToTimeline(m.id, at, track.id);
            }
          }
        }}
        onPointerDown={(e) => {
          if (e.target === e.currentTarget) store.setUI({ selectedId: null });
        }}
      >
        {clips.map((c) => (
          <ClipView key={c.id} clip={c} pps={pps} track={track} />
        ))}
      </div>
    </div>
  );
}

/** Snap a time to clip edges, markers and the playhead. */
function snapTime(t: number, ignore: string | null, tol: number) {
  const pts = [0, store.time, ...store.project.markers];
  for (const c of store.project.clips) {
    if (c.id === ignore) continue;
    pts.push(c.start, c.start + c.duration);
  }
  let best = t,
    bd = tol;
  for (const p of pts) {
    const d = Math.abs(p - t);
    if (d < bd) {
      bd = d;
      best = p;
    }
  }
  return best;
}

function ClipView({ clip, pps, track }: { clip: Clip; pps: number; track: Track }) {
  const selected = useStore((s) => s.ui.selectedId === clip.id);
  const media = useStore((s) => (clip.mediaId ? s.media[clip.mediaId] : undefined));
  const left = clip.start * pps;
  const width = Math.max(4, clip.duration * pps);

  const onDown = (mode: 'move' | 'l' | 'r') => (e: React.PointerEvent) => {
    if (track.locked || e.button > 0) return;
    e.stopPropagation();
    store.setUI({ selectedId: clip.id });
    const x0 = e.clientX,
      y0 = e.clientY;
    const orig = { ...clip };
    const maxSrc = store.mediaDuration(clip);
    let started = false;
    let rawCentre = orig.start + orig.duration / 2;
    const tol = 8 / pps;
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - x0) / pps;
      if (!started) {
        if (Math.abs(ev.clientX - x0) < 3 && Math.abs(ev.clientY - y0) < 3) return;
        started = true;
        store.beginGesture();
      }
      store.patchClip(
        clip.id,
        (c) => {
          if (mode === 'move') {
            rawCentre = orig.start + dx + orig.duration / 2;
            let s = Math.max(0, orig.start + dx);
            if (store.ui.snap) {
              const a = snapTime(s, clip.id, tol);
              const b = snapTime(s + c.duration, clip.id, tol) - c.duration;
              const da = Math.abs(a - s) > 1e-6 ? Math.abs(a - s) : Infinity;
              const db = Math.abs(b - s) > 1e-6 ? Math.abs(b - s) : Infinity;
              if (da !== Infinity || db !== Infinity) s = da <= db ? a : b;
            }
            c.start = Math.max(0, s);
            // vertical move between compatible tracks
            const el = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('[data-track]') as HTMLElement | null;
            const tid = el?.dataset.track;
            if (tid && tid !== c.trackId) {
              const tr = store.track(tid);
              if (tr && !tr.locked && accepts(tr.kind, c.kind)) c.trackId = tid;
            }
          } else if (mode === 'l') {
            let ns = orig.start + dx;
            if (store.ui.snap) ns = snapTime(ns, clip.id, tol);
            const minStart = Math.max(0, orig.start - orig.in / orig.speed);
            ns = clamp(ns, minStart, orig.start + orig.duration - 0.1);
            const d = ns - orig.start;
            c.start = ns;
            c.in = orig.in + d * orig.speed;
            c.duration = orig.duration - d;
          } else {
            let ne = orig.start + orig.duration + dx;
            if (store.ui.snap) ne = snapTime(ne, clip.id, tol);
            const maxDur = isFinite(maxSrc) ? (maxSrc - orig.in) / orig.speed : 3600;
            c.duration = clamp(ne - orig.start, 0.1, maxDur);
          }
        },
        false
      );
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      if (!started) return;
      // resolve overlaps on free tracks
      const c = store.project.clips.find((x) => x.id === clip.id);
      const tr = c && store.track(c.trackId);
      if (c && tr && tr.kind === 'video' && store.project.magnetic && mode === 'move') {
        // magnetic main track: insert where the clip's centre was dropped
        const centre = rawCentre;
        const others = store.project.clips.filter((x) => x.trackId === c.trackId && x.id !== c.id).sort((a, b) => a.start - b.start);
        let idx = others.findIndex((o) => centre < o.start + o.duration / 2);
        if (idx < 0) idx = others.length;
        const order = [...others.slice(0, idx), c, ...others.slice(idx)].map((x) => x.id);
        store.update((pr) => {
          let t = 0;
          for (const id of order) {
            const x = pr.clips.find((k) => k.id === id)!;
            x.start = t;
            t += x.duration;
          }
        }, false);
      } else if (c && tr && (tr.kind !== 'video' || !store.project.magnetic)) {
        const s = store.freeSpot(store.project, c.trackId, c.start, c.duration, c.id);
        if (s !== c.start) store.patchClip(c.id, (x) => (x.start = s), false);
      }
      store.endGesture();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  let body: React.ReactNode = null;
  if ((clip.kind === 'video' || clip.kind === 'image') && media?.sprite) {
    body = <Filmstrip clip={clip} sprite={media.sprite} count={media.spriteCount || 1} srcDur={media.duration} width={width} pps={pps} image={clip.kind === 'image'} />;
  }
  if (clip.kind === 'audio' && media?.peaks) body = <Waveform clip={clip} peaks={media.peaks} width={width} />;
  const showWave = clip.kind === 'video' && media?.peaks && track.kind === 'video';

  return (
    <div
      className={`clip c-${clip.kind} ${selected ? 'sel' : ''}`}
      style={{ left, width, background: clip.kind === 'color' ? clip.color : undefined }}
      onPointerDown={onDown('move')}
      onDoubleClick={() => store.setTime(clip.start)}
      title={clip.name}
    >
      {body}
      {showWave && (
        <div className="under-wave">
          <Waveform clip={clip} peaks={media!.peaks!} width={width} />
        </div>
      )}
      <span className="clabel">
        {clip.kind === 'text' ? <Icon name="text" size={11} /> : null}
        {clip.kind === 'text' ? clip.text?.content.split('\n')[0] : clip.name}
        {clip.removeBg && <em>AI</em>}
        {clip.speed !== 1 && <em>{clip.speed}x</em>}
        {clip.look !== 'none' && <em>FX</em>}
      </span>
      {clip.transitionIn.type !== 'none' && <i className="tr-in" style={{ width: Math.min(width / 2, clip.transitionIn.duration * pps) }} />}
      {clip.transitionOut.type !== 'none' && <i className="tr-out" style={{ width: Math.min(width / 2, clip.transitionOut.duration * pps) }} />}
      {clip.keyframes.map((k, i) => (
        <i key={i} className="kf" style={{ left: k.t * pps }} />
      ))}
      <b className="hl" onPointerDown={onDown('l')} />
      <b className="hr" onPointerDown={onDown('r')} />
    </div>
  );
}

function Filmstrip({ clip, sprite, count, srcDur, width, pps, image }: { clip: Clip; sprite: string; count: number; srcDur: number; width: number; pps: number; image: boolean }) {
  const tileW = 72;
  const n = Math.min(60, Math.ceil(width / tileW));
  const tiles = [];
  for (let i = 0; i < n; i++) {
    const tl = (i * tileW) / pps; // timeline seconds into clip
    const src = clip.in + tl * clip.speed;
    const idx = image ? 0 : clamp(Math.floor((src / Math.max(0.01, srcDur)) * count), 0, count - 1);
    tiles.push(
      <i
        key={i}
        style={{
          left: i * tileW,
          backgroundImage: `url(${sprite})`,
          backgroundSize: image ? 'cover' : `${count * 100}% 100%`,
          backgroundPosition: image ? 'center' : `${count > 1 ? (idx / (count - 1)) * 100 : 0}% 0`,
        }}
      />
    );
  }
  return <div className="film">{tiles}</div>;
}

function Waveform({ clip, peaks, width }: { clip: Clip; peaks: number[]; width: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    const w = Math.min(4000, Math.ceil(width));
    c.width = w;
    c.height = 40;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, w, 40);
    ctx.fillStyle = clip.kind === 'audio' ? 'rgba(120,255,214,.85)' : 'rgba(255,255,255,.55)';
    const a = clip.in * PEAKS_PER_SEC;
    const b = (clip.in + clip.duration * clip.speed) * PEAKS_PER_SEC;
    for (let x = 0; x < w; x += 2) {
      const i = Math.floor(a + ((b - a) * x) / w);
      const v = (peaks[i] || 0) * clip.volume * (clip.muted ? 0 : 1);
      const hh = Math.max(1, Math.min(1, v) * 36);
      ctx.fillRect(x, 20 - hh / 2, 1.4, hh);
    }
  }, [peaks, width, clip.in, clip.duration, clip.speed, clip.volume, clip.muted, clip.kind]);
  return <canvas className="wave" ref={ref} style={{ width }} />;
}
