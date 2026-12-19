import { useEffect, useRef, useState } from 'react';
import { store, transformAt, useStore, useTime } from '../core/store';
import { engine } from '../engine/renderer';
import { formatTime } from '../core/utils';
import { Icon } from './icons';

export function Preview() {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const W = useStore((s) => s.project.width);
  const H = useStore((s) => s.project.height);
  const [box, setBox] = useState({ w: 320, h: 180 });

  useEffect(() => {
    const el = wrap.current!;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      const ar = W / H;
      let w = r.width - 16,
        h = r.height - 16;
      if (w / h > ar) w = h * ar;
      else h = w / ar;
      setBox({ w: Math.max(40, w), h: Math.max(40, h) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [W, H]);

  useEffect(() => {
    const c = canvas.current!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    // preview renders at display size for speed, capped at the project size
    const k = Math.min(1, (box.w * dpr) / W);
    c.width = Math.round(W * k);
    c.height = Math.round(H * k);
    engine.previewCanvas = c;
  }, [box, W, H]);

  return (
    <div className="preview" ref={wrap}>
      <div className="stage" style={{ width: box.w, height: box.h }}>
        <canvas ref={canvas} style={{ width: box.w, height: box.h }} onClick={() => store.setUI({ selectedId: null })} />
        <Gizmo w={box.w} h={box.h} />
      </div>
    </div>
  );
}

const measure = document.createElement('canvas').getContext('2d')!;

/** Drag handles on the preview to move, scale and rotate the selected visual clip. */
function Gizmo({ w, h }: { w: number; h: number }) {
  const sel = useStore((s) => s.selected);
  const t = useTime();
  if (!sel || sel.kind === 'audio' || t < sel.start || t >= sel.start + sel.duration) return null;
  const tf = transformAt(sel, t);
  const P = store.project;
  let bw = w,
    bh = h;
  if (sel.kind === 'text' && sel.text) {
    const s = sel.text;
    const lines = s.content.split('\n');
    const size = (s.size / 1080) * Math.min(w, h);
    measure.font = `${s.italic ? 'italic ' : ''}${s.weight} ${size}px ${s.font}`;
    bw = Math.max(...lines.map((l) => measure.measureText(l).width)) + size * 0.6;
    bh = lines.length * size * 1.18 + size * 0.4;
  } else if (sel.kind === 'shape' && sel.shape) {
    const u = Math.min(w, h) / 1080;
    bw = sel.shape.w * u;
    bh = sel.shape.h * u;
  } else if (sel.mediaId && sel.fit === 'contain') {
    const m = store.media[sel.mediaId];
    if (m?.width) {
      const k = sel.crop || { l: 0, t: 0, r: 0, b: 0 };
      const ar = (m.width * (1 - k.l - k.r)) / Math.max(1, m.height * (1 - k.t - k.b));
      if (ar > P.width / P.height) bh = w / ar;
      else bw = h * ar;
    }
  }
  const style = {
    left: tf.x * w,
    top: tf.y * h,
    width: bw * tf.scale,
    height: bh * tf.scale,
    transform: `translate(-50%,-50%) rotate(${tf.rotation}deg)`,
  };

  const drag = (mode: 'move' | 'scale' | 'rotate') => (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const start = { x: e.clientX, y: e.clientY, tf };
    const rect = (e.currentTarget as HTMLElement).closest('.stage')!.getBoundingClientRect();
    const cx = rect.left + tf.x * w,
      cy = rect.top + tf.y * h;
    const d0 = Math.hypot(e.clientX - cx, e.clientY - cy);
    const a0 = Math.atan2(e.clientY - cy, e.clientX - cx);
    store.beginGesture();
    const move = (ev: PointerEvent) => {
      if (mode === 'move') {
        let x = start.tf.x + (ev.clientX - start.x) / w;
        let y = start.tf.y + (ev.clientY - start.y) / h;
        if (Math.abs(x - 0.5) < 0.012) x = 0.5;
        if (Math.abs(y - 0.5) < 0.012) y = 0.5;
        store.setTransform(sel.id, { x, y }, false);
      } else if (mode === 'scale') {
        const d = Math.hypot(ev.clientX - cx, ev.clientY - cy);
        store.setTransform(sel.id, { scale: Math.max(0.05, start.tf.scale * (d / Math.max(1, d0))) }, false);
      } else {
        const a = Math.atan2(ev.clientY - cy, ev.clientX - cx);
        let r = start.tf.rotation + ((a - a0) * 180) / Math.PI;
        for (const snap of [-180, -90, 0, 90, 180]) if (Math.abs(r - snap) < 4) r = snap;
        store.setTransform(sel.id, { rotation: Math.round(r * 10) / 10 }, false);
      }
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      store.endGesture();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  return (
    <div className="gizmo" style={style} onPointerDown={drag('move')}>
      <i className="h tl" onPointerDown={drag('scale')} />
      <i className="h tr" onPointerDown={drag('scale')} />
      <i className="h bl" onPointerDown={drag('scale')} />
      <i className="h br" onPointerDown={drag('scale')} />
      <i className="rot" onPointerDown={drag('rotate')} />
    </div>
  );
}

export function Transport() {
  const playing = useStore((s) => s.ui.playing);
  const fps = useStore((s) => s.project.fps);
  const dur = useStore((s) => s.duration());
  const t = useTime();
  return (
    <div className="transport">
      <span className="tc">
        <b>{formatTime(t, fps)}</b> / {formatTime(dur, fps)}
      </span>
      <div className="tbtns">
        <button className="icon" onClick={() => store.setTime(0)} title="Go to start (Home)">
          <Icon name="start" />
        </button>
        <button className="icon" onClick={() => store.setTime(store.time - 1 / fps)} title="Previous frame (Left)">
          <Icon name="back" />
        </button>
        <button className="play" onClick={() => engine.toggle()} title="Play or pause (Space)">
          <Icon name={playing ? 'pause' : 'play'} size={22} />
        </button>
        <button className="icon" onClick={() => store.setTime(store.time + 1 / fps)} title="Next frame (Right)">
          <Icon name="fwd" />
        </button>
        <button className="icon" onClick={() => store.setTime(store.duration())} title="Go to end (End)">
          <Icon name="end" />
        </button>
      </div>
      <span className="tc right">{fps} fps</span>
    </div>
  );
}
