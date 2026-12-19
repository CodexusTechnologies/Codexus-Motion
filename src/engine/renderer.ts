// Real time compositor and playback engine.
import { store, transformAt } from '../core/store';
import type { Clip, Project, Track, Transform } from '../core/types';
import { clamp, easeOutBack } from '../core/utils';
import { GLFX } from './glfx';

type El = HTMLVideoElement | HTMLAudioElement;

interface Voice {
  el: El;
  gain?: GainNode;
  url: string;
}

class Engine {
  private voices = new Map<string, Voice>();
  private images = new Map<string, HTMLImageElement>();
  private fx: GLFX | null = null;
  audio: AudioContext | null = null;
  master: GainNode | null = null;
  monitor: GainNode | null = null;
  recordDest: MediaStreamAudioDestinationNode | null = null;
  previewCanvas: HTMLCanvasElement | null = null;
  private last = 0;
  /** Extra draw target used while exporting */
  exportTarget: { ctx: CanvasRenderingContext2D; w: number; h: number } | null = null;
  onFrame: ((t: number) => void) | null = null;
  onEnded: (() => void) | null = null;
  playEnd = Infinity;

  start() {
    const loop = (now: number) => {
      this.tick(now);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  ensureAudio() {
    if (this.audio) {
      if (this.audio.state === 'suspended') this.audio.resume();
      return;
    }
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    this.audio = new AC();
    this.master = this.audio.createGain();
    this.monitor = this.audio.createGain();
    this.master.connect(this.monitor);
    this.monitor.connect(this.audio.destination);
    this.recordDest = this.audio.createMediaStreamDestination();
    this.master.connect(this.recordDest);
    for (const v of this.voices.values()) this.route(v);
  }

  private route(v: Voice) {
    if (!this.audio || v.gain) return;
    try {
      const src = this.audio.createMediaElementSource(v.el);
      v.gain = this.audio.createGain();
      src.connect(v.gain);
      v.gain.connect(this.master!);
    } catch {
      /* element already routed */
    }
  }

  private voice(c: Clip): Voice | null {
    const m = c.mediaId ? store.media[c.mediaId] : undefined;
    if (!m || !m.url) return null;
    let v = this.voices.get(c.id);
    if (v && v.url !== m.url) {
      v.el.pause();
      this.voices.delete(c.id);
      v = undefined;
    }
    if (!v) {
      const el = m.kind === 'video' ? document.createElement('video') : document.createElement('audio');
      el.preload = 'auto';
      el.src = m.url;
      (el as HTMLVideoElement).playsInline = true;
      el.crossOrigin = 'anonymous';
      v = { el, url: m.url };
      this.voices.set(c.id, v);
      this.route(v);
    }
    return v;
  }

  private image(mediaId: string) {
    const m = store.media[mediaId];
    if (!m || !m.url) return null;
    let i = this.images.get(mediaId);
    if (!i || i.src !== m.url) {
      i = new Image();
      i.src = m.url;
      this.images.set(mediaId, i);
    }
    return i.complete && i.naturalWidth ? i : null;
  }

  play() {
    this.ensureAudio();
    if (store.time >= store.duration() - 0.05) store.setTime(0);
    this.last = performance.now();
    store.setUI({ playing: true });
  }
  pause() {
    store.setUI({ playing: false });
    for (const v of this.voices.values()) v.el.pause();
  }
  toggle() {
    store.ui.playing ? this.pause() : this.play();
  }

  private tick(now: number) {
    const playing = store.ui.playing;
    if (playing) {
      // while exporting, follow the wall clock exactly so the recording keeps real timing
      const dt = Math.min(this.exportTarget ? 1 : 0.1, (now - this.last) / 1000);
      let t = store.time + dt;
      const end = Math.min(store.duration(), this.playEnd);
      if (t >= end) {
        t = end;
        store.setTime(t);
        this.pause();
        this.onEnded?.();
      } else store.setTime(t);
    }
    this.last = now;
    this.syncMedia(store.time, store.ui.playing);
    if (this.previewCanvas) {
      const c = this.previewCanvas;
      const ctx = c.getContext('2d')!;
      this.draw(ctx, c.width, c.height, store.time, store.project);
    }
    if (this.exportTarget) {
      const e = this.exportTarget;
      this.draw(e.ctx, e.w, e.h, store.time, store.project);
    }
    this.onFrame?.(store.time);
  }

  private syncMedia(t: number, playing: boolean) {
    const p = store.project;
    const live = new Set<string>();
    for (const c of p.clips) {
      if (c.kind !== 'video' && c.kind !== 'audio') continue;
      const tr = p.tracks.find((x) => x.id === c.trackId);
      const active = t >= c.start && t < c.start + c.duration;
      // keep upcoming clips warm
      const soon = t >= c.start - 1.5 && t < c.start + c.duration;
      if (!soon && !this.voices.has(c.id)) continue;
      const v = this.voice(c);
      if (!v) continue;
      live.add(c.id);
      const el = v.el;
      const target = c.in + Math.max(0, t - c.start) * c.speed;
      const vol = this.volumeAt(c, t, tr);
      if (v.gain) v.gain.gain.value = vol;
      else el.volume = clamp(vol, 0, 1);
      if (active && playing) {
        if (el.playbackRate !== c.speed) el.playbackRate = c.speed;
        if (el.paused) {
          el.currentTime = target;
          el.play().catch(() => undefined);
        } else if (Math.abs(el.currentTime - target) > 0.25) el.currentTime = target;
      } else {
        if (!el.paused) el.pause();
        const want = active ? target : c.in;
        if (!el.seeking && Math.abs(el.currentTime - want) > 0.5 / p.fps) el.currentTime = want;
      }
    }
    for (const [id, v] of this.voices) {
      if (!live.has(id)) {
        v.el.pause();
        if (!p.clips.some((c) => c.id === id)) {
          v.el.removeAttribute('src');
          v.el.load();
          this.voices.delete(id);
        }
      }
    }
  }

  private volumeAt(c: Clip, t: number, tr?: Track) {
    if (c.muted || tr?.muted) return 0;
    let v = c.volume;
    const lt = t - c.start;
    if (c.audioFadeIn > 0 && lt < c.audioFadeIn) v *= lt / c.audioFadeIn;
    const rem = c.start + c.duration - t;
    if (c.audioFadeOut > 0 && rem < c.audioFadeOut) v *= Math.max(0, rem / c.audioFadeOut);
    return Math.max(0, v);
  }

  /** Composite the whole project at time t into ctx. */
  draw(ctx: CanvasRenderingContext2D, W: number, H: number, t: number, p: Project) {
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = p.background;
    ctx.fillRect(0, 0, W, H);
    // bottom track first: tracks array is ordered top to bottom
    const order = [...p.tracks].reverse();
    for (const tr of order) {
      if (tr.hidden || tr.kind === 'audio') continue;
      for (const c of p.clips) {
        if (c.trackId !== tr.id) continue;
        if (t < c.start || t >= c.start + c.duration) continue;
        this.drawClip(ctx, W, H, t, c);
      }
    }
    ctx.restore();
  }

  private transitionState(c: Clip, t: number) {
    const s = { alpha: 1, dx: 0, dy: 0, scale: 1, rot: 0, wipe: 1, blur: 0 };
    const lt = t - c.start;
    const rem = c.start + c.duration - t;
    const apply = (type: string, k: number, dir: 1 | -1) => {
      // k: 0 = fully hidden, 1 = fully shown
      const e = 1 - Math.pow(1 - k, 3);
      switch (type) {
        case 'fade':
          s.alpha *= k;
          break;
        case 'slideLeft':
          s.dx += (1 - e) * dir;
          break;
        case 'slideRight':
          s.dx -= (1 - e) * dir;
          break;
        case 'slideUp':
          s.dy += (1 - e) * dir;
          break;
        case 'zoom':
          s.scale *= 0.4 + 0.6 * e;
          s.alpha *= k;
          break;
        case 'wipe':
          s.wipe = Math.min(s.wipe, e);
          break;
        case 'spin':
          s.rot += (1 - e) * 180 * dir;
          s.scale *= 0.3 + 0.7 * e;
          s.alpha *= k;
          break;
        case 'blur':
          s.blur += (1 - k) * 6;
          s.alpha *= Math.min(1, k * 1.5);
          break;
      }
    };
    const ti = c.transitionIn;
    if (ti.type !== 'none' && lt < ti.duration) apply(ti.type, clamp(lt / ti.duration, 0, 1), 1);
    const to = c.transitionOut;
    if (to.type !== 'none' && rem < to.duration) apply(to.type, clamp(rem / to.duration, 0, 1), -1);
    return s;
  }

  private drawClip(ctx: CanvasRenderingContext2D, W: number, H: number, t: number, c: Clip) {
    const tf: Transform = transformAt(c, t);
    const tr = this.transitionState(c, t);
    const unit = Math.min(W, H) / 1080;

    let src: CanvasImageSource | null = null;
    let sw = W,
      sh = H;
    if (c.kind === 'video') {
      const v = this.voices.get(c.id)?.el as HTMLVideoElement | undefined;
      if (!v || v.readyState < 2) return;
      src = v;
      sw = v.videoWidth;
      sh = v.videoHeight;
    } else if (c.kind === 'image' && c.mediaId) {
      const i = this.image(c.mediaId);
      if (!i) return;
      src = i;
      sw = i.naturalWidth;
      sh = i.naturalHeight;
    }

    ctx.save();
    ctx.globalAlpha = clamp(tf.opacity * tr.alpha, 0, 1);
    ctx.globalCompositeOperation = c.blend || 'source-over';
    ctx.translate(tf.x * W + tr.dx * W, tf.y * H + tr.dy * H);
    ctx.rotate(((tf.rotation + tr.rot) * Math.PI) / 180);
    const sc = tf.scale * tr.scale;
    ctx.scale(sc, sc);

    if (c.kind === 'text' && c.text) {
      this.drawText(ctx, c, t, unit, tr.wipe);
      ctx.restore();
      return;
    }

    // base size
    let dw = W,
      dh = H;
    if (c.kind !== 'color') {
      const ar = sw / Math.max(1, sh);
      const car = W / H;
      if (c.fit === 'contain') {
        if (ar > car) dh = W / ar;
        else dw = H * ar;
      } else if (c.fit === 'cover') {
        if (ar > car) dw = H * ar;
        else dh = W / ar;
      }
    }
    if (tr.wipe < 1) {
      ctx.beginPath();
      ctx.rect(-dw / 2, -dh / 2, dw * tr.wipe, dh);
      ctx.clip();
    }

    if (c.kind === 'color') {
      ctx.fillStyle = c.color || '#000';
      ctx.fillRect(-dw / 2, -dh / 2, dw, dh);
      ctx.restore();
      return;
    }

    if (src) {
      const needsFx = !GLFX.neutral(c.filters, c.chroma) || tr.blur > 0;
      let drawn = false;
      if (needsFx) {
        if (!this.fx) this.fx = new GLFX();
        const scaleDown = Math.min(1, 1920 / Math.max(dw * sc, 1));
        const out = this.fx.apply(src as TexImageSource, Math.min(sw, dw * sc * scaleDown), Math.min(sh, dh * sc * scaleDown), c.filters, c.chroma, tr.blur);
        if (out) {
          ctx.drawImage(out, -dw / 2, -dh / 2, dw, dh);
          drawn = true;
        }
      }
      if (!drawn) ctx.drawImage(src, -dw / 2, -dh / 2, dw, dh);
    }
    ctx.restore();
  }

  private drawText(ctx: CanvasRenderingContext2D, c: Clip, t: number, unit: number, wipe: number) {
    const s = c.text!;
    const lt = t - c.start;
    const rem = c.start + c.duration - t;
    let content = s.content;
    const inDur = Math.min(0.6, c.duration / 3);
    if (s.anim !== 'none' && lt < inDur) {
      const k = lt / inDur;
      switch (s.anim) {
        case 'fade':
          ctx.globalAlpha *= k;
          break;
        case 'pop': {
          const e = Math.max(0.01, easeOutBack(k));
          ctx.scale(e, e);
          break;
        }
        case 'slideUp':
          ctx.translate(0, (1 - (1 - Math.pow(1 - k, 3))) * 120 * unit);
          ctx.globalAlpha *= k;
          break;
        case 'bounce': {
          const b = Math.abs(Math.sin(k * Math.PI * 2.5)) * (1 - k);
          ctx.translate(0, -b * 140 * unit);
          break;
        }
      }
    }
    if (s.anim === 'typewriter') {
      const tw = Math.min(c.duration * 0.6, content.length * 0.06);
      content = content.slice(0, Math.max(0, Math.floor((lt / Math.max(0.01, tw)) * content.length)));
    }
    if (s.anim !== 'none' && s.anim !== 'typewriter' && rem < 0.3 && c.transitionOut.type === 'none') ctx.globalAlpha *= Math.max(0, rem / 0.3);

    const size = s.size * unit;
    ctx.font = `${s.italic ? 'italic ' : ''}${s.weight} ${size}px ${s.font}`;
    ctx.textAlign = s.align;
    ctx.textBaseline = 'middle';
    const lines = content.split('\n');
    const lh = size * 1.18;
    const widths = lines.map((l) => ctx.measureText(l).width);
    const maxW = Math.max(1, ...widths);
    const totalH = lh * lines.length;
    const ax = s.align === 'left' ? 0 : s.align === 'right' ? -maxW : -maxW / 2;
    if (wipe < 1) {
      ctx.beginPath();
      ctx.rect(ax - size, -totalH / 2 - size, (maxW + size * 2) * wipe, totalH + size * 2);
      ctx.clip();
    }
    if (s.background) {
      const pad = size * 0.35;
      ctx.fillStyle = s.background;
      roundRect(ctx, ax - pad, -totalH / 2 - pad * 0.6, maxW + pad * 2, totalH + pad * 1.2, size * 0.25);
      ctx.fill();
    }
    const lx = s.align === 'left' ? ax : s.align === 'right' ? 0 : 0;
    lines.forEach((line, i) => {
      const y = -totalH / 2 + lh * (i + 0.5);
      if (s.shadow) {
        ctx.shadowColor = 'rgba(0,0,0,0.55)';
        ctx.shadowBlur = size * 0.18;
        ctx.shadowOffsetY = size * 0.05;
      }
      if (s.strokeWidth > 0) {
        ctx.lineJoin = 'round';
        ctx.lineWidth = s.strokeWidth * 2 * unit;
        ctx.strokeStyle = s.stroke;
        ctx.strokeText(line, lx, y);
        ctx.shadowColor = 'transparent';
      }
      ctx.fillStyle = s.color;
      ctx.fillText(line, lx, y);
      ctx.shadowColor = 'transparent';
    });
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export const engine = new Engine();
