// Real time compositor and playback engine.
import { store, transformAt } from '../core/store';
import type { Clip, Project, Track, Transform } from '../core/types';
import { clamp, easeOutBack } from '../core/utils';
import { GLFX } from './glfx';
import { buildFxChain, fxKey, type FxChain } from './audiofx';
import { maskFor } from '../ai/segmentation';

type El = HTMLVideoElement | HTMLAudioElement;

interface Voice {
  el: El;
  gain?: GainNode;
  src?: MediaElementAudioSourceNode;
  fx?: FxChain;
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
      v.src = this.audio.createMediaElementSource(v.el);
      v.gain = this.audio.createGain();
      v.src.connect(v.gain);
      v.gain.connect(this.master!);
    } catch {
      /* element already routed */
    }
  }

  /** Insert or update the voice effect chain for a clip (enhance, denoise, echo...). */
  private applyFx(v: Voice, c: Clip) {
    if (!this.audio || !v.gain) return;
    const fx = c.audioFx;
    const want = fx.enhance || fx.denoise || fx.preset !== 'none' ? fxKey(fx) : '';
    const have = v.fx?.key || '';
    if (want === have) return;
    v.gain.disconnect();
    v.fx?.output.disconnect();
    v.fx = undefined;
    if (want) {
      v.fx = buildFxChain(this.audio, fx);
      v.gain.connect(v.fx.input);
      v.fx.output.connect(this.master!);
    } else v.gain.connect(this.master!);
  }

  videoFor(clipId: string): HTMLVideoElement | undefined {
    const v = this.voices.get(clipId)?.el;
    return v instanceof HTMLVideoElement ? v : undefined;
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
      this.applyFx(v, c);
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

  volumeAt(c: Clip, t: number, tr?: Track) {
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

  private layer: HTMLCanvasElement | null = null;

  private drawClip(ctx: CanvasRenderingContext2D, W: number, H: number, t: number, c: Clip) {
    const tf: Transform = transformAt(c, t);
    const tr = this.transitionState(c, t);
    const unit = Math.min(W, H) / 1080;
    const masked = c.mask && c.mask.type !== 'none' && c.kind !== 'text';

    let src: CanvasImageSource | null = null;
    let sw = W,
      sh = H;
    let srcTime = 0;
    if (c.kind === 'video') {
      const v = this.voices.get(c.id)?.el as HTMLVideoElement | undefined;
      if (!v || v.readyState < 2) return;
      src = v;
      sw = v.videoWidth;
      sh = v.videoHeight;
      srcTime = v.currentTime;
    } else if (c.kind === 'image' && c.mediaId) {
      const i = this.image(c.mediaId);
      if (!i) return;
      src = i;
      sw = i.naturalWidth;
      sh = i.naturalHeight;
    }
    const cr = c.crop || { l: 0, t: 0, r: 0, b: 0 };
    const cw = sw * Math.max(0.02, 1 - cr.l - cr.r);
    const ch = sh * Math.max(0.02, 1 - cr.t - cr.b);

    // a clip with a shape mask is drawn on its own layer first
    let target = ctx;
    if (masked) {
      if (!this.layer) this.layer = document.createElement('canvas');
      if (this.layer.width !== W || this.layer.height !== H) {
        this.layer.width = W;
        this.layer.height = H;
      }
      target = this.layer.getContext('2d')!;
      target.setTransform(1, 0, 0, 1, 0, 0);
      target.clearRect(0, 0, W, H);
    }

    target.save();
    if (!masked) {
      target.globalAlpha = clamp(tf.opacity * tr.alpha, 0, 1);
      target.globalCompositeOperation = c.blend || 'source-over';
    }
    let jx = 0,
      jy = 0,
      jr = 0;
    const sk = c.effects?.shake || 0;
    if (sk > 0) {
      const n = (k: number) => Math.sin(t * 37.1 * k) * Math.cos(t * 23.7 + k * 3.1);
      jx = n(1) * sk * 0.025;
      jy = n(2) * sk * 0.025;
      jr = n(3) * sk * 2.5;
    }
    target.translate((tf.x + tr.dx + jx) * W, (tf.y + tr.dy + jy) * H);
    target.rotate(((tf.rotation + tr.rot + jr) * Math.PI) / 180);
    const sc = tf.scale * tr.scale * (sk > 0 ? 1 + sk * 0.04 : 1);
    target.scale(sc * (c.flipH ? -1 : 1), sc * (c.flipV ? -1 : 1));

    if (c.kind === 'text' && c.text) {
      this.drawText(target, c, t, unit, tr.wipe);
      target.restore();
      return;
    }

    // base size
    let dw = W,
      dh = H;
    if (c.kind === 'shape' && c.shape) {
      dw = c.shape.w * unit;
      dh = c.shape.h * unit;
    } else if (c.kind !== 'color') {
      const ar = cw / Math.max(1, ch);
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
      target.beginPath();
      target.rect(-dw / 2, -dh / 2, dw * tr.wipe, dh);
      target.clip();
    }

    if (c.kind === 'color') {
      target.fillStyle = c.color || '#000';
      target.fillRect(-dw / 2, -dh / 2, dw, dh);
    } else if (c.kind === 'shape' && c.shape) {
      drawShape(target, c.shape, dw, dh, unit);
    } else if (src) {
      const e = c.effects;
      const bgMask = c.removeBg ? maskFor(c.id, src, srcTime, c.kind === 'image') : null;
      const needsFx = !GLFX.neutral(c.filters, c.chroma, e, cr, !!bgMask) || tr.blur > 0;
      let drawn = false;
      if (needsFx) {
        if (!this.fx) this.fx = new GLFX();
        const scaleDown = Math.min(1, 1920 / Math.max(dw * sc, 1));
        const out = this.fx.apply(src as TexImageSource, Math.min(cw, dw * sc * scaleDown), Math.min(ch, dh * sc * scaleDown), {
          filters: c.filters,
          chroma: c.chroma,
          effects: e,
          crop: cr,
          extraBlur: tr.blur,
          time: t,
          mask: bgMask,
        });
        if (out) {
          target.drawImage(out, -dw / 2, -dh / 2, dw, dh);
          drawn = true;
        }
      }
      if (!drawn) target.drawImage(src, cr.l * sw, cr.t * sh, cw, ch, -dw / 2, -dh / 2, dw, dh);
    }

    if (masked) {
      applyMask(target, c.mask, dw, dh);
      target.restore();
      ctx.save();
      ctx.globalAlpha = clamp(tf.opacity * tr.alpha, 0, 1);
      ctx.globalCompositeOperation = c.blend || 'source-over';
      ctx.drawImage(this.layer!, 0, 0);
      ctx.restore();
      return;
    }
    target.restore();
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
    const paint = (str: string, x: number, y: number, fill: string) => {
      if (s.shadow) {
        ctx.shadowColor = 'rgba(0,0,0,0.55)';
        ctx.shadowBlur = size * 0.18;
        ctx.shadowOffsetY = size * 0.05;
      }
      if (s.strokeWidth > 0) {
        ctx.lineJoin = 'round';
        ctx.lineWidth = s.strokeWidth * 2 * unit;
        ctx.strokeStyle = s.stroke;
        ctx.strokeText(str, x, y);
        ctx.shadowColor = 'transparent';
      }
      ctx.fillStyle = fill;
      ctx.fillText(str, x, y);
      ctx.shadowColor = 'transparent';
    };
    const karaoke = s.words && s.words.length && s.highlight && s.anim !== 'typewriter';
    if (!karaoke) {
      ctx.textAlign = s.align;
      lines.forEach((line, i) => paint(line, 0, -totalH / 2 + lh * (i + 0.5), s.color));
      return;
    }
    // word by word, the spoken word lights up
    ctx.textAlign = 'left';
    const space = ctx.measureText(' ').width;
    let wi = 0;
    lines.forEach((line, i) => {
      const y = -totalH / 2 + lh * (i + 0.5);
      const lw = widths[i];
      let x = s.align === 'left' ? ax : s.align === 'right' ? -lw : -lw / 2;
      for (const token of line.split(' ')) {
        if (!token) continue;
        const w = s.words![wi++];
        const active = w && lt >= w.s && lt < w.e + 0.05;
        const tw = ctx.measureText(token).width;
        if (active) {
          ctx.save();
          ctx.translate(x + tw / 2, y);
          ctx.scale(1.08, 1.08);
          paint(token, -tw / 2, 0, s.highlight!);
          ctx.restore();
        } else paint(token, x, y, s.color);
        x += tw + space;
      }
    });
  }
}

function drawShape(ctx: CanvasRenderingContext2D, sh: NonNullable<Clip['shape']>, w: number, h: number, unit: number) {
  ctx.beginPath();
  const x = -w / 2,
    y = -h / 2;
  switch (sh.type) {
    case 'rect':
      ctx.rect(x, y, w, h);
      break;
    case 'rounded':
      roundRect(ctx, x, y, w, h, Math.min(w, h) * 0.18);
      break;
    case 'circle':
      ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
      break;
    case 'triangle':
      ctx.moveTo(0, y);
      ctx.lineTo(w / 2, h / 2);
      ctx.lineTo(x, h / 2);
      ctx.closePath();
      break;
    case 'star':
      starPath(ctx, w, h);
      break;
    case 'heart':
      heartPath(ctx, w, h);
      break;
    case 'arrow':
      ctx.moveTo(x, -h * 0.18);
      ctx.lineTo(w * 0.1, -h * 0.18);
      ctx.lineTo(w * 0.1, y);
      ctx.lineTo(w / 2, 0);
      ctx.lineTo(w * 0.1, h / 2);
      ctx.lineTo(w * 0.1, h * 0.18);
      ctx.lineTo(x, h * 0.18);
      ctx.closePath();
      break;
    case 'line':
      ctx.rect(x, -Math.max(2, h * 0.04), w, Math.max(4, h * 0.08));
      break;
  }
  if (sh.fill && sh.fill !== 'transparent') {
    ctx.fillStyle = sh.fill;
    ctx.fill();
  }
  if (sh.strokeWidth > 0) {
    ctx.lineWidth = sh.strokeWidth * unit;
    ctx.strokeStyle = sh.stroke;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
}

function starPath(ctx: CanvasRenderingContext2D, w: number, h: number) {
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.42 : 1;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const px = Math.cos(a) * (w / 2) * r,
      py = Math.sin(a) * (h / 2) * r;
    i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
  }
  ctx.closePath();
}

function heartPath(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const sx = w / 2,
    sy = h / 2;
  ctx.moveTo(0, sy * 0.85);
  ctx.bezierCurveTo(-sx * 1.2, -sy * 0.05, -sx * 0.6, -sy * 1.05, 0, -sy * 0.45);
  ctx.bezierCurveTo(sx * 0.6, -sy * 1.05, sx * 1.2, -sy * 0.05, 0, sy * 0.85);
  ctx.closePath();
}

/** Keep only the part of the layer inside the mask shape (in clip space). */
function applyMask(ctx: CanvasRenderingContext2D, m: Clip['mask'], dw: number, dh: number) {
  ctx.save();
  ctx.globalCompositeOperation = m.invert ? 'destination-out' : 'destination-in';
  const cx = (m.x - 0.5) * dw,
    cy = (m.y - 0.5) * dh;
  const mw = m.w * dw,
    mh = m.h * dh;
  const f = Math.max(0, m.feather) * Math.min(mw, mh) * 0.5;
  ctx.translate(cx, cy);
  ctx.rotate((m.rotation * Math.PI) / 180);
  if (m.type === 'linear' || m.type === 'mirror') {
    const big = Math.max(dw, dh) * 4;
    const g = ctx.createLinearGradient(0, -mh / 2 - f, 0, m.type === 'mirror' ? mh / 2 + f : -mh / 2 + f + 1);
    if (m.type === 'mirror') {
      const k = f / (mh + 2 * f || 1);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(Math.min(0.49, 2 * k), 'rgba(0,0,0,1)');
      g.addColorStop(Math.max(0.51, 1 - 2 * k), 'rgba(0,0,0,1)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(-big, -mh / 2 - f, big * 2, mh + 2 * f);
    } else {
      // a line through the mask centre: everything below it stays visible
      const lf = Math.max(0.5, m.feather * dh * 0.25);
      const lg = ctx.createLinearGradient(0, -lf, 0, lf);
      lg.addColorStop(0, 'rgba(0,0,0,0)');
      lg.addColorStop(1, 'rgba(0,0,0,1)');
      ctx.fillStyle = lg;
      ctx.fillRect(-big, -lf, big * 2, big);
    }
  } else {
    if (f > 0) ctx.filter = `blur(${f.toFixed(1)}px)`;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    if (m.type === 'circle') ctx.ellipse(0, 0, Math.max(1, mw / 2 - f), Math.max(1, mh / 2 - f), 0, 0, Math.PI * 2);
    else if (m.type === 'rect') roundRect(ctx, -mw / 2 + f, -mh / 2 + f, Math.max(1, mw - 2 * f), Math.max(1, mh - 2 * f), Math.min(mw, mh) * 0.04);
    else if (m.type === 'star') starPath(ctx, mw - 2 * f, mh - 2 * f);
    else if (m.type === 'heart') heartPath(ctx, mw - 2 * f, mh - 2 * f);
    ctx.fill();
    ctx.filter = 'none';
  }
  ctx.restore();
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
(window as any).__cxmEngine = engine;
