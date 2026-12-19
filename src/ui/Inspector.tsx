import { store, transformAt, useStore, useTime } from '../core/store';
import { ASPECTS, FONTS, LOOKS, SHAPES, TRANSITIONS } from '../core/presets';
import type { Blend, Clip, Effects, Filters, MaskType, TextAnim, TransitionType } from '../core/types';
import { AUDIO_PRESETS } from '../engine/audiofx';
import { beatMarkers, freezeFrame } from '../core/tools';
import { DEFAULT_EFFECTS, DEFAULT_MASK } from '../core/store';
import { formatTime } from '../core/utils';
import { Section, Seg, Slider, Toggle } from './controls';
import { Icon } from './icons';

const pct = (v: number) => `${Math.round(v * 100)}%`;

export function Inspector() {
  const sel = useStore((s) => s.selected);
  const tab = useStore((s) => s.ui.inspectorTab);
  if (!sel) return <ProjectSettings />;

  const visual = sel.kind === 'video' || sel.kind === 'image';
  const tabs: { id: string; label: string }[] = [];
  if (sel.kind === 'text') tabs.push({ id: 'text', label: 'Text' });
  if (sel.kind === 'shape') tabs.push({ id: 'shape', label: 'Shape' });
  if (sel.kind !== 'audio') tabs.push({ id: 'basic', label: 'Transform' });
  if (visual) tabs.push({ id: 'crop', label: 'Crop' });
  if (sel.kind === 'video' || sel.kind === 'audio') tabs.push({ id: 'audio', label: 'Audio' });
  if (sel.kind === 'video' || sel.kind === 'audio') tabs.push({ id: 'speed', label: 'Speed' });
  if (visual) tabs.push({ id: 'adjust', label: 'Adjust' });
  if (visual) tabs.push({ id: 'effects', label: 'Effects' });
  if (visual) tabs.push({ id: 'chroma', label: 'Cutout' });
  if (sel.kind !== 'audio' && sel.kind !== 'text') tabs.push({ id: 'mask', label: 'Mask' });
  if (sel.kind !== 'audio') tabs.push({ id: 'anim', label: 'Animate' });
  const active = tabs.find((t) => t.id === tab) ? tab : tabs[0].id;

  return (
    <aside className="inspector">
      <div className="insp-head">
        <span className={`kdot k-${sel.kind}`} />
        <b title={sel.name}>{sel.kind === 'text' ? 'Text clip' : sel.name}</b>
        <button className="icon" onClick={() => store.copyStyle()} title="Copy style (Ctrl+Alt+C)">
          <Icon name="copy" size={15} />
        </button>
        <button className="icon" onClick={() => store.pasteStyle()} title="Paste style (Ctrl+Alt+V)">
          <Icon name="paste" size={15} />
        </button>
        <button className="icon" onClick={() => store.setUI({ selectedId: null })} title="Close">
          <Icon name="close" size={16} />
        </button>
      </div>
      <nav className="insp-tabs">
        {tabs.map((t) => (
          <button key={t.id} className={active === t.id ? 'on' : ''} onClick={() => store.setUI({ inspectorTab: t.id })}>
            {t.label}
          </button>
        ))}
      </nav>
      <div className="insp-body">
        {active === 'text' && <TextPanel c={sel} />}
        {active === 'basic' && <TransformPanel c={sel} />}
        {active === 'audio' && <AudioPanel c={sel} />}
        {active === 'speed' && <SpeedPanel c={sel} />}
        {active === 'adjust' && <AdjustPanel c={sel} />}
        {active === 'chroma' && <ChromaPanel c={sel} />}
        {active === 'crop' && <CropPanel c={sel} />}
        {active === 'effects' && <EffectsPanel c={sel} />}
        {active === 'mask' && <MaskPanel c={sel} />}
        {active === 'shape' && <ShapePanel c={sel} />}
        {active === 'anim' && <AnimPanel c={sel} />}
      </div>
    </aside>
  );
}

function ProjectSettings() {
  const p = useStore((s) => s.project);
  const dur = useStore((s) => s.duration());
  const nClips = p.clips.length;
  return (
    <aside className="inspector">
      <div className="insp-head">
        <Icon name="sliders" size={16} />
        <b>Project</b>
      </div>
      <div className="insp-body">
        <Section title="Name">
          <input type="text" value={p.name} onChange={(e) => store.update((d) => (d.name = e.target.value), false)} />
        </Section>
        <Section title="Canvas">
          <div className="ratio-grid">
            {ASPECTS.map((a) => (
              <button key={a.id} className={p.width === a.w && p.height === a.h ? 'on' : ''} onClick={() => store.update((d) => ((d.width = a.w), (d.height = a.h)))}>
                <i style={{ aspectRatio: `${a.w}/${a.h}` }} />
                <b>{a.name}</b>
                <small>{a.hint}</small>
              </button>
            ))}
          </div>
        </Section>
        <Section title="Frame rate">
          <Seg value={p.fps} options={[24, 25, 30, 50, 60].map((f) => ({ id: f, label: String(f) }))} onChange={(f) => store.update((d) => (d.fps = f))} />
        </Section>
        <Section title="Background">
          <div className="row">
            <input type="color" value={p.background} onChange={(e) => store.update((d) => (d.background = e.target.value), false)} />
            <span className="muted">{p.background}</span>
          </div>
        </Section>
        <Section title="Timeline">
          <Toggle label="Magnetic main track" value={p.magnetic} onChange={(v) => store.update((d) => (d.magnetic = v))} />
        </Section>
        <div className="stats">
          <div>
            <b>{formatTime(dur, p.fps)}</b>
            <small>Duration</small>
          </div>
          <div>
            <b>{nClips}</b>
            <small>Clips</small>
          </div>
          <div>
            <b>
              {p.width}×{p.height}
            </b>
            <small>Resolution</small>
          </div>
        </div>
        <p className="hint">Select a clip on the timeline to edit it. Everything autosaves on this device.</p>
      </div>
    </aside>
  );
}

function TextPanel({ c }: { c: Clip }) {
  const s = c.text!;
  const set = (patch: Partial<typeof s>, record = true) =>
    store.patchClip(
      c.id,
      (x) => {
        Object.assign(x.text!, patch);
        if (patch.content !== undefined) x.name = patch.content.split('\n')[0] || 'Text';
      },
      record
    );
  return (
    <>
      <Section title="Content">
        <textarea value={s.content} rows={3} onFocus={() => store.beginGesture()} onBlur={() => store.endGesture()} onChange={(e) => set({ content: e.target.value }, false)} />
      </Section>
      <Section title="Font">
        <select value={s.font} onChange={(e) => set({ font: e.target.value })}>
          {FONTS.map((f) => (
            <option key={f} value={f} style={{ fontFamily: f }}>
              {f.split(',')[0].replace(/"/g, '')}
            </option>
          ))}
        </select>
        <Slider label="Size" value={s.size} min={16} max={320} step={1} onChange={(v, r) => set({ size: v }, r)} format={(v) => `${v}`} />
        <Seg
          value={s.weight}
          options={[
            { id: 400, label: 'Regular' },
            { id: 600, label: 'Semi' },
            { id: 800, label: 'Bold' },
            { id: 900, label: 'Black' },
          ]}
          onChange={(v) => set({ weight: v })}
        />
        <div className="row gap">
          <Seg
            value={s.align}
            options={[
              { id: 'left', label: 'Left' },
              { id: 'center', label: 'Center' },
              { id: 'right', label: 'Right' },
            ]}
            onChange={(v) => set({ align: v })}
          />
          <button className={`chip ${s.italic ? 'on' : ''}`} onClick={() => set({ italic: !s.italic })}>
            <i>Italic</i>
          </button>
        </div>
      </Section>
      <Section title="Style">
        <div className="colors">
          <label>
            Fill <input type="color" value={s.color.startsWith('#') ? s.color : '#ffffff'} onChange={(e) => set({ color: e.target.value }, false)} />
          </label>
          <label>
            Stroke <input type="color" value={s.stroke} onChange={(e) => set({ stroke: e.target.value }, false)} />
          </label>
          <label>
            Box{' '}
            <input type="color" value={s.background.startsWith('#') ? s.background : '#000000'} onChange={(e) => set({ background: e.target.value }, false)} />
          </label>
        </div>
        <Slider label="Stroke" value={s.strokeWidth} min={0} max={20} step={0.5} onChange={(v, r) => set({ strokeWidth: v }, r)} format={(v) => `${v}`} />
        <Toggle label="Shadow" value={s.shadow} onChange={(v) => set({ shadow: v })} />
        <Toggle label="Background box" value={!!s.background} onChange={(v) => set({ background: v ? 'rgba(0,0,0,0.6)' : '' })} />
        {s.words && s.words.length > 0 && (
          <div className="row gap">
            <Toggle label="Highlight spoken word" value={!!s.highlight} onChange={(v) => set({ highlight: v ? '#ffd166' : '' })} />
            {s.highlight && <input type="color" value={s.highlight} onChange={(e) => set({ highlight: e.target.value }, false)} />}
          </div>
        )}
      </Section>
      <Section title="Text animation">
        <div className="anim-grid">
          {(['none', 'fade', 'pop', 'typewriter', 'slideUp', 'bounce'] as TextAnim[]).map((a) => (
            <button key={a} className={s.anim === a ? 'on' : ''} onClick={() => set({ anim: a })}>
              {a === 'slideUp' ? 'Rise' : a[0].toUpperCase() + a.slice(1)}
            </button>
          ))}
        </div>
      </Section>
    </>
  );
}

function TransformPanel({ c }: { c: Clip }) {
  const t = useTime();
  const tf = transformAt(c, t);
  const set = (p: Partial<typeof tf>, r: boolean) => store.setTransform(c.id, p, r);
  const lt = t - c.start;
  const onKey = c.keyframes.some((k) => Math.abs(k.t - lt) < 0.5 / store.project.fps);
  const inRange = t >= c.start && t <= c.start + c.duration;
  return (
    <>
      <Section
        title="Position and size"
        right={
          <button className={`kfbtn ${onKey ? 'on' : ''}`} disabled={!inRange} onClick={() => store.toggleKeyframe(c.id)} title="Add or remove keyframe at playhead">
            <Icon name="diamond" size={13} /> {onKey ? 'Keyframe set' : 'Add keyframe'}
          </button>
        }
      >
        <Slider label="Scale" value={tf.scale} min={0.05} max={4} onChange={(v, r) => set({ scale: v }, r)} format={pct} reset={1} />
        <Slider label="X" value={tf.x} min={-0.5} max={1.5} step={0.001} onChange={(v, r) => set({ x: v }, r)} format={(v) => `${Math.round((v - 0.5) * 100)}`} reset={0.5} />
        <Slider label="Y" value={tf.y} min={-0.5} max={1.5} step={0.001} onChange={(v, r) => set({ y: v }, r)} format={(v) => `${Math.round((v - 0.5) * 100)}`} reset={0.5} />
        <Slider label="Rotate" value={tf.rotation} min={-180} max={180} step={0.5} onChange={(v, r) => set({ rotation: v }, r)} format={(v) => `${v.toFixed(0)}°`} reset={0} />
        <Slider label="Opacity" value={tf.opacity} min={0} max={1} onChange={(v, r) => set({ opacity: v }, r)} format={pct} reset={1} />
        {c.keyframes.length > 0 && (
          <p className="hint">
            {c.keyframes.length} keyframe{c.keyframes.length > 1 ? 's' : ''}. Changes at the playhead create or update a keyframe.{' '}
            <a onClick={() => store.patchClip(c.id, (x) => ((x.transform = transformAt(x, store.time)), (x.keyframes = [])))}>Clear all</a>
          </p>
        )}
      </Section>
      <Section title="Flip and rotate">
        <div className="row gap">
          <button className={`chip ${c.flipH ? 'on' : ''}`} onClick={() => store.patchClip(c.id, (x) => (x.flipH = !x.flipH))}>
            Mirror
          </button>
          <button className={`chip ${c.flipV ? 'on' : ''}`} onClick={() => store.patchClip(c.id, (x) => (x.flipV = !x.flipV))}>
            Flip
          </button>
          <button className="chip" onClick={() => set({ rotation: ((Math.round(tf.rotation / 90) * 90 + 90 + 180) % 360) - 180 }, true)}>
            Rotate 90°
          </button>
        </div>
      </Section>
      {c.kind !== 'text' && c.kind !== 'shape' && (
        <Section title="Layout">
          <Seg
            value={c.fit}
            options={[
              { id: 'contain', label: 'Fit' },
              { id: 'cover', label: 'Fill' },
              { id: 'stretch', label: 'Stretch' },
            ]}
            onChange={(v) => store.patchClip(c.id, (x) => (x.fit = v))}
          />
          {c.kind === 'color' && (
            <div className="row">
              <input type="color" value={c.color} onChange={(e) => store.patchClip(c.id, (x) => (x.color = e.target.value), false)} />
              <span className="muted">Clip color</span>
            </div>
          )}
        </Section>
      )}
      <Section title="Blend">
        <select value={c.blend} onChange={(e) => store.patchClip(c.id, (x) => (x.blend = e.target.value as Blend))}>
          {[
            ['source-over', 'Normal'],
            ['screen', 'Screen'],
            ['multiply', 'Multiply'],
            ['overlay', 'Overlay'],
            ['lighten', 'Lighten'],
            ['darken', 'Darken'],
            ['difference', 'Difference'],
          ].map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </Section>
      <Section title="Quick positions">
        <div className="qpos">
          {[
            [0.25, 0.25],
            [0.5, 0.25],
            [0.75, 0.25],
            [0.25, 0.5],
            [0.5, 0.5],
            [0.75, 0.5],
            [0.25, 0.75],
            [0.5, 0.75],
            [0.75, 0.75],
          ].map(([x, y]) => (
            <button key={`${x}${y}`} onClick={() => set({ x, y }, true)} aria-label={`Move to ${x}, ${y}`}>
              <i />
            </button>
          ))}
        </div>
      </Section>
    </>
  );
}

function AudioPanel({ c }: { c: Clip }) {
  const set = (fn: (x: Clip) => void, r = true) => store.patchClip(c.id, fn, r);
  return (
    <>
      <Section title="Volume" right={<Toggle label="Mute" value={c.muted} onChange={(v) => set((x) => (x.muted = v))} />}>
        <Slider label="Volume" value={c.volume} min={0} max={2} onChange={(v, r) => set((x) => (x.volume = v), r)} format={pct} reset={1} />
      </Section>
      <Section title="Fades">
        <Slider label="Fade in" value={c.audioFadeIn} min={0} max={Math.min(10, c.duration / 2)} step={0.1} onChange={(v, r) => set((x) => (x.audioFadeIn = v), r)} format={(v) => `${v.toFixed(1)}s`} reset={0} />
        <Slider label="Fade out" value={c.audioFadeOut} min={0} max={Math.min(10, c.duration / 2)} step={0.1} onChange={(v, r) => set((x) => (x.audioFadeOut = v), r)} format={(v) => `${v.toFixed(1)}s`} reset={0} />
      </Section>
      <Section title="Voice and sound">
        <Toggle label="Enhance voice" value={c.audioFx.enhance} onChange={(v) => set((x) => (x.audioFx.enhance = v))} />
        <Toggle label="Reduce noise" value={c.audioFx.denoise} onChange={(v) => set((x) => (x.audioFx.denoise = v))} />
        <div className="anim-grid">
          {AUDIO_PRESETS.map((a) => (
            <button key={a.id} className={c.audioFx.preset === a.id ? 'on' : ''} onClick={() => set((x) => (x.audioFx.preset = a.id))}>
              {a.name}
            </button>
          ))}
        </div>
      </Section>
      <Section title="Beat sync">
        <button className="wide" onClick={() => beatMarkers(c.id)}>
          Detect beats and add markers
        </button>
      </Section>
      {c.kind === 'video' && (
        <Section title="Extract">
          <button
            className="wide"
            onClick={() => {
              const at = store.firstTrack('audio');
              if (!at || !c.mediaId) return;
              store.update((p) => {
                const v = p.clips.find((x) => x.id === c.id)!;
                v.muted = true;
                p.clips.push({ ...structuredClone(v), id: `clp_${Math.random().toString(36).slice(2, 9)}`, kind: 'audio', trackId: at.id, muted: false, keyframes: [], transitionIn: { type: 'none', duration: 0.5 }, transitionOut: { type: 'none', duration: 0.5 } });
              });
              store.toast('Audio extracted to the audio track');
            }}
          >
            Extract audio to its own track
          </button>
        </Section>
      )}
    </>
  );
}

function SpeedPanel({ c }: { c: Clip }) {
  const speeds = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];
  return (
    <>
      <Section title="Playback speed">
        <div className="speed-grid">
          {speeds.map((s) => (
            <button key={s} className={c.speed === s ? 'on' : ''} onClick={() => store.setSpeed(c.id, s)}>
              {s}x
            </button>
          ))}
        </div>
        <Slider label="Custom" value={c.speed} min={0.1} max={8} step={0.05} onChange={(v) => store.setSpeed(c.id, Math.round(v * 100) / 100)} format={(v) => `${v.toFixed(2)}x`} reset={1} />
        <p className="hint">Clip length on the timeline: {formatTime(c.duration, store.project.fps)}</p>
      </Section>
      {c.kind === 'video' && (
        <Section title="Freeze frame">
          <p className="hint">Holds the frame under the playhead as a 2 second still.</p>
          <button className="wide" onClick={() => freezeFrame()}>
            Freeze frame at playhead
          </button>
        </Section>
      )}
    </>
  );
}

function AdjustPanel({ c }: { c: Clip }) {
  const f = c.filters;
  const set = (k: keyof Filters) => (v: number, r: boolean) =>
    store.patchClip(
      c.id,
      (x) => {
        x.filters[k] = v;
        x.look = 'custom';
      },
      r
    );
  return (
    <>
      <Section title="Filter">
        <select
          value={LOOKS.some((l) => l.id === c.look) ? c.look : 'custom'}
          onChange={(e) => {
            const l = LOOKS.find((x) => x.id === e.target.value);
            if (l) store.patchClip(c.id, (x) => ((x.look = l.id), (x.filters = { brightness: 0, contrast: 1, saturation: 1, hue: 0, temperature: 0, blur: 0, grayscale: 0, sepia: 0, vignette: 0, ...l.filters })));
          }}
        >
          {LOOKS.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
          <option value="custom">Custom</option>
        </select>
      </Section>
      <Section title="Light and color">
        <Slider label="Brightness" value={f.brightness} min={-1} max={1} onChange={set('brightness')} format={(v) => `${Math.round(v * 100)}`} reset={0} />
        <Slider label="Contrast" value={f.contrast} min={0} max={2} onChange={set('contrast')} format={pct} reset={1} />
        <Slider label="Saturation" value={f.saturation} min={0} max={2} onChange={set('saturation')} format={pct} reset={1} />
        <Slider label="Temperature" value={f.temperature} min={-1} max={1} onChange={set('temperature')} format={(v) => `${Math.round(v * 100)}`} reset={0} />
        <Slider label="Hue" value={f.hue} min={-180} max={180} step={1} onChange={set('hue')} format={(v) => `${v}°`} reset={0} />
      </Section>
      <Section title="Effects">
        <Slider label="Blur" value={f.blur} min={0} max={10} step={0.1} onChange={set('blur')} format={(v) => v.toFixed(1)} reset={0} />
        <Slider label="Vignette" value={f.vignette} min={0} max={1} onChange={set('vignette')} format={pct} reset={0} />
        <Slider label="Sepia" value={f.sepia} min={0} max={1} onChange={set('sepia')} format={pct} reset={0} />
        <Slider label="Mono" value={f.grayscale} min={0} max={1} onChange={set('grayscale')} format={pct} reset={0} />
      </Section>
      <button className="wide" onClick={() => store.patchClip(c.id, (x) => ((x.look = 'none'), (x.filters = { brightness: 0, contrast: 1, saturation: 1, hue: 0, temperature: 0, blur: 0, grayscale: 0, sepia: 0, vignette: 0 })))}>
        Reset adjustments
      </button>
    </>
  );
}

function ChromaPanel({ c }: { c: Clip }) {
  const k = c.chroma;
  const set = (fn: (x: Clip) => void, r = true) => store.patchClip(c.id, fn, r);
  return (
    <>
      <Section title="Remove background (AI)" right={<Toggle label="" value={c.removeBg} onChange={(v) => set((x) => (x.removeBg = v))} />}>
        <p className="hint">Cuts out people automatically, no green screen needed. Runs privately on this device. Put the clip on an overlay track above a new background.</p>
      </Section>
      <Section title="Chroma key" right={<Toggle label="" value={k.enabled} onChange={(v) => set((x) => (x.chroma.enabled = v))} />}>
        <p className="hint">Removes a green or blue screen so the layers underneath show through. Put the keyed clip on an overlay track.</p>
        <div className="row gap">
          {['#00ff00', '#00b140', '#0047bb', '#0000ff'].map((col) => (
            <button key={col} className={`swatch ${k.color === col ? 'on' : ''}`} style={{ background: col }} onClick={() => set((x) => ((x.chroma.color = col), (x.chroma.enabled = true)))} />
          ))}
          <input type="color" value={k.color} onChange={(e) => set((x) => ((x.chroma.color = e.target.value), (x.chroma.enabled = true)), false)} />
        </div>
        <Slider label="Strength" value={k.similarity} min={0} max={1} onChange={(v, r) => set((x) => (x.chroma.similarity = v), r)} format={pct} reset={0.18} />
        <Slider label="Edge soft" value={k.smoothness} min={0} max={1} onChange={(v, r) => set((x) => (x.chroma.smoothness = v), r)} format={pct} reset={0.08} />
      </Section>
    </>
  );
}

function AnimPanel({ c }: { c: Clip }) {
  const set = (key: 'transitionIn' | 'transitionOut', p: Partial<{ type: TransitionType; duration: number }>, r = true) => store.patchClip(c.id, (x) => Object.assign(x[key], p), r);
  return (
    <>
      {(['transitionIn', 'transitionOut'] as const).map((key) => (
        <Section key={key} title={key === 'transitionIn' ? 'Animation in' : 'Animation out'}>
          <div className="anim-grid">
            {TRANSITIONS.map((t) => (
              <button key={t.id} className={c[key].type === t.id ? 'on' : ''} onClick={() => set(key, { type: t.id })}>
                <b>{t.icon}</b> {t.name}
              </button>
            ))}
          </div>
          <Slider label="Duration" value={c[key].duration} min={0.1} max={Math.max(0.2, Math.min(3, c.duration / 2))} step={0.05} onChange={(v, r) => set(key, { duration: v }, r)} format={(v) => `${v.toFixed(2)}s`} />
        </Section>
      ))}
    </>
  );
}

function CropPanel({ c }: { c: Clip }) {
  const k = c.crop;
  const set = (p: Partial<Clip['crop']>, r: boolean) => store.patchClip(c.id, (x) => Object.assign(x.crop, p), r);
  const m = c.mediaId ? store.media[c.mediaId] : undefined;
  const ratio = (target: number) => {
    if (!m?.width) return;
    const src = m.width / m.height;
    if (src > target) {
      const cut = (1 - target / src) / 2;
      set({ l: cut, r: cut, t: 0, b: 0 }, true);
    } else {
      const cut = (1 - src / target) / 2;
      set({ l: 0, r: 0, t: cut, b: cut }, true);
    }
  };
  return (
    <>
      <Section title="Crop">
        <Slider label="Left" value={k.l} min={0} max={0.9 - k.r} onChange={(v, r) => set({ l: v }, r)} format={pct} reset={0} />
        <Slider label="Right" value={k.r} min={0} max={0.9 - k.l} onChange={(v, r) => set({ r: v }, r)} format={pct} reset={0} />
        <Slider label="Top" value={k.t} min={0} max={0.9 - k.b} onChange={(v, r) => set({ t: v }, r)} format={pct} reset={0} />
        <Slider label="Bottom" value={k.b} min={0} max={0.9 - k.t} onChange={(v, r) => set({ b: v }, r)} format={pct} reset={0} />
      </Section>
      <Section title="Crop to ratio">
        <div className="row gap">
          {[
            ['Free', 0],
            ['16:9', 16 / 9],
            ['9:16', 9 / 16],
            ['1:1', 1],
            ['4:5', 4 / 5],
          ].map(([l, r]) => (
            <button key={l as string} className="chip" onClick={() => (r ? ratio(r as number) : set({ l: 0, r: 0, t: 0, b: 0 }, true))}>
              {l}
            </button>
          ))}
        </div>
      </Section>
    </>
  );
}

function EffectsPanel({ c }: { c: Clip }) {
  const e = c.effects;
  const set = (k: keyof Effects) => (v: number, r: boolean) => store.patchClip(c.id, (x) => (x.effects[k] = v), r);
  return (
    <>
      <Section title="Motion">
        <Slider label="Shake" value={e.shake} min={0} max={1} onChange={set('shake')} format={pct} reset={0} />
        <Slider label="Glitch" value={e.glitch} min={0} max={1} onChange={set('glitch')} format={pct} reset={0} />
      </Section>
      <Section title="Look">
        <Slider label="RGB split" value={e.rgbSplit} min={0} max={1} onChange={set('rgbSplit')} format={pct} reset={0} />
        <Slider label="Film grain" value={e.grain} min={0} max={1} onChange={set('grain')} format={pct} reset={0} />
        <Slider label="Pixelate" value={e.pixelate} min={0} max={1} onChange={set('pixelate')} format={pct} reset={0} />
        <Slider label="Sharpen" value={e.sharpen} min={0} max={1} onChange={set('sharpen')} format={pct} reset={0} />
        <Slider label="Invert" value={e.invert} min={0} max={1} onChange={set('invert')} format={pct} reset={0} />
      </Section>
      <button className="wide" onClick={() => store.patchClip(c.id, (x) => (x.effects = { ...DEFAULT_EFFECTS }))}>
        Remove all effects
      </button>
    </>
  );
}

function MaskPanel({ c }: { c: Clip }) {
  const m = c.mask;
  const set = (p: Partial<Clip['mask']>, r = true) => store.patchClip(c.id, (x) => Object.assign(x.mask, p), r);
  const types: { id: MaskType; label: string }[] = [
    { id: 'none', label: 'None' },
    { id: 'circle', label: 'Circle' },
    { id: 'rect', label: 'Rectangle' },
    { id: 'linear', label: 'Linear' },
    { id: 'mirror', label: 'Band' },
    { id: 'heart', label: 'Heart' },
    { id: 'star', label: 'Star' },
  ];
  return (
    <>
      <Section title="Mask shape">
        <div className="anim-grid">
          {types.map((t) => (
            <button key={t.id} className={m.type === t.id ? 'on' : ''} onClick={() => set(t.id === 'none' ? { ...DEFAULT_MASK } : { type: t.id })}>
              {t.label}
            </button>
          ))}
        </div>
      </Section>
      {m.type !== 'none' && (
        <Section title="Mask settings" right={<Toggle label="Invert" value={m.invert} onChange={(v) => set({ invert: v })} />}>
          <Slider label="X" value={m.x} min={0} max={1} step={0.001} onChange={(v, r) => set({ x: v }, r)} format={(v) => `${Math.round((v - 0.5) * 100)}`} reset={0.5} />
          <Slider label="Y" value={m.y} min={0} max={1} step={0.001} onChange={(v, r) => set({ y: v }, r)} format={(v) => `${Math.round((v - 0.5) * 100)}`} reset={0.5} />
          <Slider label="Width" value={m.w} min={0.05} max={1.5} onChange={(v, r) => set({ w: v }, r)} format={pct} reset={0.6} />
          <Slider label="Height" value={m.h} min={0.05} max={1.5} onChange={(v, r) => set({ h: v }, r)} format={pct} reset={0.6} />
          <Slider label="Feather" value={m.feather} min={0} max={1} onChange={(v, r) => set({ feather: v }, r)} format={pct} reset={0.15} />
          <Slider label="Rotate" value={m.rotation} min={-180} max={180} step={1} onChange={(v, r) => set({ rotation: v }, r)} format={(v) => `${v}°`} reset={0} />
        </Section>
      )}
    </>
  );
}

function ShapePanel({ c }: { c: Clip }) {
  const sh = c.shape!;
  const set = (p: Partial<NonNullable<Clip['shape']>>, r = true) => store.patchClip(c.id, (x) => Object.assign(x.shape!, p), r);
  return (
    <>
      <Section title="Shape">
        <div className="anim-grid">
          {SHAPES.map((s) => (
            <button key={s.type} className={sh.type === s.type ? 'on' : ''} onClick={() => set({ type: s.type })}>
              {s.name}
            </button>
          ))}
        </div>
      </Section>
      <Section title="Style">
        <div className="colors">
          <label>
            Fill <input type="color" value={sh.fill.startsWith('#') ? sh.fill : '#ffffff'} onChange={(e) => set({ fill: e.target.value }, false)} />
          </label>
          <label>
            Outline <input type="color" value={sh.stroke} onChange={(e) => set({ stroke: e.target.value }, false)} />
          </label>
          <button className="chip" onClick={() => set({ fill: sh.fill === 'transparent' ? '#f149a7' : 'transparent' })}>
            {sh.fill === 'transparent' ? 'Fill on' : 'No fill'}
          </button>
        </div>
        <Slider label="Outline" value={sh.strokeWidth} min={0} max={40} step={1} onChange={(v, r) => set({ strokeWidth: v }, r)} format={(v) => `${v}`} reset={0} />
        <Slider label="Width" value={sh.w} min={10} max={2000} step={1} onChange={(v, r) => set({ w: v }, r)} format={(v) => `${v}`} />
        <Slider label="Height" value={sh.h} min={10} max={2000} step={1} onChange={(v, r) => set({ h: v }, r)} format={(v) => `${v}`} />
      </Section>
    </>
  );
}
