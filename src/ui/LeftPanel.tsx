import { useState } from 'react';
import { store, useStore } from '../core/store';
import { BACKGROUNDS, EFFECT_PRESETS, LOOKS, SHAPES, STICKERS, TEXT_PRESETS, TRANSITIONS } from '../core/presets';
import { DEFAULT_EFFECTS } from '../core/store';
import { beatMarkers, exportAudioWav, startVoiceover, stopVoiceover } from '../core/tools';
import { importFiles, pickFiles } from '../core/media';
import type { LeftTab, MediaItem } from '../core/types';
import { formatBytes, formatShort } from '../core/utils';
import { Icon } from './icons';

export const TABS: { id: LeftTab; label: string; icon: string }[] = [
  { id: 'media', label: 'Media', icon: 'media' },
  { id: 'audio', label: 'Audio', icon: 'audio' },
  { id: 'text', label: 'Text', icon: 'text' },
  { id: 'stickers', label: 'Stickers', icon: 'sticker' },
  { id: 'effects', label: 'Effects', icon: 'sparkle' },
  { id: 'looks', label: 'Filters', icon: 'looks' },
  { id: 'transitions', label: 'Transitions', icon: 'transitions' },
  { id: 'backgrounds', label: 'Colors', icon: 'backgrounds' },
];

export function LeftPanel({ mobile = false }: { mobile?: boolean }) {
  const tab = useStore((s) => s.ui.leftTab);
  return (
    <aside className="left">
      {!mobile && (
        <nav className="tabs-vert">
          {TABS.map((t) => (
            <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => store.setUI({ leftTab: t.id })}>
              <Icon name={t.icon} size={20} />
              <span>{t.label}</span>
            </button>
          ))}
        </nav>
      )}
      <div className="left-body">
        {tab === 'media' && <MediaTab />}
        {tab === 'audio' && <AudioTab />}
        {tab === 'text' && <TextTab />}
        {tab === 'stickers' && <StickersTab />}
        {tab === 'effects' && <EffectsTab />}
        {tab === 'looks' && <LooksTab />}
        {tab === 'transitions' && <TransitionsTab />}
        {tab === 'backgrounds' && <BackgroundsTab />}
      </div>
    </aside>
  );
}

function MediaTab() {
  const media = useStore((s) => Object.values(s.media));
  const [filter, setFilter] = useState<'all' | 'video' | 'image' | 'audio'>('all');
  const [over, setOver] = useState(false);
  const list = media.filter((m) => filter === 'all' || m.kind === filter);
  return (
    <div
      className={`media-tab ${over ? 'drop' : ''}`}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        importFiles(e.dataTransfer.files);
      }}
    >
      <button className="import" onClick={() => pickFiles(false)}>
        <Icon name="plus" size={22} />
        <div>
          <b>Import media</b>
          <small>Video, audio and images. Drop files here.</small>
        </div>
      </button>
      <div className="chips">
        {(['all', 'video', 'image', 'audio'] as const).map((f) => (
          <button key={f} className={filter === f ? 'on' : ''} onClick={() => setFilter(f)}>
            {f[0].toUpperCase() + f.slice(1)}
          </button>
        ))}
      </div>
      {list.length === 0 && <p className="empty">Your imported files appear here. Tap a file to add it to the timeline.</p>}
      <div className="grid">
        {list.map((m) => (
          <MediaCard key={m.id} m={m} />
        ))}
      </div>
    </div>
  );
}

function MediaCard({ m }: { m: MediaItem }) {
  const thumbStyle = m.sprite ? { backgroundImage: `url(${m.sprite})`, backgroundSize: m.kind === 'video' ? `${(m.spriteCount || 1) * 100}% 100%` : 'cover' } : {};
  return (
    <div
      className={`mcard ${m.missing ? 'missing' : ''}`}
      draggable={!m.missing}
      onDragStart={(e) => e.dataTransfer.setData('text/cxm-media', m.id)}
      onClick={() => (m.missing ? pickFiles(false) : store.addMediaToTimeline(m.id))}
      title={m.missing ? `Missing: import ${m.name} to relink` : `${m.name}\nClick to add to timeline or drag onto a track`}
    >
      <div className={`thumb k-${m.kind}`} style={thumbStyle}>
        {m.kind === 'audio' && <Wave peaks={m.peaks} />}
        {m.kind !== 'image' && <span className="dur">{formatShort(m.duration)}</span>}
        <span className="kind">
          <Icon name={m.kind} size={13} />
        </span>
        <button
          className="rm"
          title="Remove from project"
          onClick={(e) => {
            e.stopPropagation();
            if (confirm(`Remove ${m.name} and its clips?`)) store.removeMedia(m.id);
          }}
        >
          <Icon name="close" size={12} />
        </button>
        <span className="add">
          <Icon name="plus" size={16} />
        </span>
      </div>
      <div className="mname">{m.missing ? 'Missing file' : m.name}</div>
      <div className="msize">{m.width ? `${m.width}×${m.height} · ` : ''}{formatBytes(m.size)}</div>
    </div>
  );
}

function Wave({ peaks }: { peaks?: number[] }) {
  if (!peaks) return null;
  const n = 48;
  const bars = Array.from({ length: n }, (_, i) => peaks[Math.floor((i / n) * peaks.length)] || 0);
  return (
    <div className="mini-wave">
      {bars.map((b, i) => (
        <i key={i} style={{ height: `${8 + b * 80}%` }} />
      ))}
    </div>
  );
}

function TextTab() {
  return (
    <div className="preset-tab">
      <button className="import ai" onClick={() => store.setUI({ captionsOpen: true })}>
        <Icon name="captions" size={22} />
        <div>
          <b>Auto captions</b>
          <small>AI turns speech into timed, styled captions</small>
        </div>
      </button>
      <button className="import" onClick={() => store.addText()}>
        <Icon name="text" size={22} />
        <div>
          <b>Add text</b>
          <small>Placed at the playhead on the text track</small>
        </div>
      </button>
      <h5>Text styles</h5>
      <div className="tgrid">
        {TEXT_PRESETS.map((p) => (
          <button key={p.id} className="tpreset" onClick={() => store.addText(p.style, p.y)}>
            <span
              style={{
                fontFamily: p.style.font,
                fontWeight: p.style.weight,
                fontStyle: p.style.italic ? 'italic' : undefined,
                color: p.style.color && p.style.color !== 'rgba(0,0,0,0)' ? p.style.color : '#fff',
                WebkitTextStroke: p.style.strokeWidth ? `1px ${p.style.stroke}` : undefined,
                background: p.style.background || undefined,
                padding: p.style.background ? '2px 6px' : undefined,
                borderRadius: 4,
              }}
            >
              {p.name}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

function LooksTab() {
  const sel = useStore((s) => s.selected);
  const usable = sel && (sel.kind === 'video' || sel.kind === 'image');
  return (
    <div className="preset-tab">
      <p className="hint">{usable ? `Applying to: ${sel!.name}` : 'Select a video or image clip, then pick a filter.'}</p>
      <div className="lgrid">
        {LOOKS.map((l) => (
          <button
            key={l.id}
            className={`look ${sel?.look === l.id ? 'on' : ''}`}
            disabled={!usable}
            onClick={() =>
              sel &&
              store.patchClip(sel.id, (c) => {
                c.look = l.id;
                c.filters = { brightness: 0, contrast: 1, saturation: 1, hue: 0, temperature: 0, blur: 0, grayscale: 0, sepia: 0, vignette: 0, ...l.filters };
              })
            }
          >
            <i style={{ background: l.swatch }} />
            <span>{l.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function TransitionsTab() {
  const sel = useStore((s) => s.selected);
  return (
    <div className="preset-tab">
      <p className="hint">{sel ? `Applying to: ${sel.name}` : 'Select a clip, then choose how it enters and leaves.'}</p>
      {(['transitionIn', 'transitionOut'] as const).map((key) => (
        <div key={key}>
          <h5>{key === 'transitionIn' ? 'In' : 'Out'}</h5>
          <div className="trgrid">
            {TRANSITIONS.map((t) => (
              <button key={t.id} disabled={!sel} className={sel?.[key].type === t.id ? 'on' : ''} onClick={() => sel && store.patchClip(sel.id, (c) => (c[key].type = t.id))}>
                <b>{t.icon}</b>
                <span>{t.name}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
      <button
        className="wide"
        disabled={!sel}
        onClick={() => {
          if (!sel) return;
          const main = store.project.clips.filter((c) => c.trackId === sel.trackId);
          store.update((p) => {
            p.clips.forEach((c) => {
              if (main.some((m) => m.id === c.id)) {
                c.transitionIn = { ...sel.transitionIn };
                c.transitionOut = { ...sel.transitionOut };
              }
            });
          });
          store.toast('Transitions applied to every clip on this track');
        }}
      >
        Apply to all clips on this track
      </button>
    </div>
  );
}

function BackgroundsTab() {
  const bg = useStore((s) => s.project.background);
  return (
    <div className="preset-tab">
      <h5>Canvas background</h5>
      <div className="swatches">
        {BACKGROUNDS.map((c) => (
          <button key={c} className={bg === c ? 'on' : ''} style={{ background: c }} onClick={() => store.update((p) => (p.background = c))} title={c} />
        ))}
        <input type="color" value={bg} onChange={(e) => store.update((p) => (p.background = e.target.value), false)} title="Custom color" />
      </div>
      <h5>Add color clip</h5>
      <p className="hint">A solid color clip on the main track. Great for intros, outros and title cards.</p>
      <div className="swatches">
        {BACKGROUNDS.map((c) => (
          <button key={c} style={{ background: c }} onClick={() => store.addColor(c)} title={`Add ${c} clip`} />
        ))}
      </div>
    </div>
  );
}

function AudioTab() {
  const recording = useStore((s) => s.ui.recording);
  const sel = useStore((s) => s.selected);
  const audio = useStore((s) => Object.values(s.media).filter((m) => m.kind === 'audio'));
  return (
    <div className="preset-tab">
      <button
        className={`import ${recording ? 'rec' : ''}`}
        onClick={async () => {
          try {
            recording ? await stopVoiceover() : await startVoiceover();
          } catch (e: any) {
            store.toast(e?.message || 'Microphone not available');
          }
        }}
      >
        <Icon name="mic" size={22} />
        <div>
          <b>{recording ? 'Stop recording' : 'Record voiceover'}</b>
          <small>{recording ? 'Recording... your edit is playing' : 'Narrate over your video from the playhead'}</small>
        </div>
      </button>
      <button className="import" onClick={() => pickFiles(false)}>
        <Icon name="audio" size={22} />
        <div>
          <b>Add music or sound</b>
          <small>MP3, WAV, M4A, AAC, OGG and FLAC</small>
        </div>
      </button>
      <h5>Beat sync</h5>
      <p className="hint">{sel && (sel.kind === 'audio' || sel.kind === 'video') ? `Find the beats in ${sel.name} and place markers on them. Clips then snap to the music.` : 'Select a music clip on the timeline to find its beats.'}</p>
      <button className="wide" disabled={!sel || (sel.kind !== 'audio' && sel.kind !== 'video')} onClick={() => sel && beatMarkers(sel.id)}>
        Detect beats
      </button>
      <button className="wide" onClick={() => store.update((p) => (p.markers = []))}>
        Clear all markers
      </button>
      <h5>Audio in this project</h5>
      {audio.length === 0 && <p className="hint">No audio files yet.</p>}
      <div className="grid">
        {audio.map((m) => (
          <MediaCard key={m.id} m={m} />
        ))}
      </div>
      <h5>Export</h5>
      <button className="wide" onClick={async () => store.toast((await exportAudioWav()) || '')}>
        Export audio as WAV
      </button>
    </div>
  );
}

function StickersTab() {
  return (
    <div className="preset-tab">
      <h5>Stickers</h5>
      <div className="stickers">
        {STICKERS.map((e) => (
          <button key={e} onClick={() => store.addText({ content: e, size: 220, shadow: false, strokeWidth: 0, anim: 'pop', weight: 400 }, 0.4)} title="Add sticker">
            {e}
          </button>
        ))}
      </div>
      <h5>Shapes</h5>
      <div className="shapes">
        {SHAPES.map((sh) => (
          <button key={sh.type} onClick={() => store.addShape({ type: sh.type, h: sh.type === 'line' ? 60 : sh.type === 'arrow' ? 220 : 360, w: sh.type === 'line' || sh.type === 'arrow' ? 520 : 360 })} title={`Add ${sh.name}`}>
            <i className={`shp shp-${sh.type}`} />
            <span>{sh.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function EffectsTab() {
  const sel = useStore((s) => s.selected);
  const usable = sel && (sel.kind === 'video' || sel.kind === 'image');
  return (
    <div className="preset-tab">
      <p className="hint">{usable ? `Applying to: ${sel!.name}` : 'Select a video or image clip, then pick an effect.'}</p>
      <div className="trgrid">
        {EFFECT_PRESETS.map((fx) => (
          <button
            key={fx.id}
            disabled={!usable}
            className={usable && JSON.stringify({ ...DEFAULT_EFFECTS, ...fx.effects }) === JSON.stringify(sel!.effects) ? 'on' : ''}
            onClick={() => sel && store.patchClip(sel.id, (c) => (c.effects = { ...DEFAULT_EFFECTS, ...fx.effects }))}
          >
            <b>{fx.icon}</b>
            <span>{fx.name}</span>
          </button>
        ))}
      </div>
      <p className="hint">Fine tune each effect in the Effects tab of the inspector.</p>
    </div>
  );
}
