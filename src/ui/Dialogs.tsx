import { useMemo, useState } from 'react';
import { store, useStore } from '../core/store';
import { formatBytes, formatTime } from '../core/utils';
import { bitrate, cancelExport, outputSize, QUALITY, RESOLUTIONS, runExport, supportedFormats } from '../engine/exporter';
import { platformName } from '../engine/platform';
import { Icon } from './icons';
import { Seg } from './controls';

export function ExportDialog() {
  const open = useStore((s) => s.ui.exportOpen);
  const dur = useStore((s) => s.duration());
  const formats = useMemo(() => supportedFormats(), []);
  const [res, setRes] = useState(1080);
  const [fps, setFps] = useState(store.project.fps);
  const [quality, setQuality] = useState('high');
  const [fmt, setFmt] = useState(formats[0]?.id);
  const [progress, setProgress] = useState<number | null>(null);
  const [done, setDone] = useState<string | null>(null);
  if (!open) return null;
  const format = formats.find((f) => f.id === fmt) || formats[0];
  const opts = { resolution: res, fps, quality, format };
  const size = outputSize(res);
  const est = format ? (bitrate(opts) / 8) * dur + 24_000 * dur : 0;

  const start = async () => {
    setDone(null);
    setProgress(0);
    try {
      const msg = await runExport(opts, setProgress);
      setDone(msg);
    } catch (e: any) {
      store.toast(e?.message || 'Export failed');
    }
    setProgress(null);
  };

  return (
    <div className="modal-bg" onClick={() => progress === null && store.setUI({ exportOpen: false })}>
      <div className="modal export" onClick={(e) => e.stopPropagation()}>
        <header>
          <h3>
            <Icon name="export" /> Export video
          </h3>
          {progress === null && (
            <button className="icon" onClick={() => store.setUI({ exportOpen: false })}>
              <Icon name="close" />
            </button>
          )}
        </header>
        {!format ? (
          <p className="hint">Video recording is not available in this browser. Please use the Codexus Motion desktop or mobile app.</p>
        ) : progress !== null ? (
          <div className="progress">
            <div className="ring" style={{ ['--p' as any]: `${progress * 360}deg` }}>
              <b>{Math.round(progress * 100)}%</b>
            </div>
            <p>
              Rendering {size.w}×{size.h} at {fps} fps
            </p>
            <p className="hint">Keep this window open while Codexus Motion renders your video in real time.</p>
            <button className="ghost" onClick={cancelExport}>
              Cancel
            </button>
          </div>
        ) : (
          <>
            {done && <div className="done">✓ {done}</div>}
            <label className="field">
              <span>Resolution</span>
              <Seg value={res} options={RESOLUTIONS.map((r) => ({ id: r.id, label: r.label.split(' ')[0] }))} onChange={setRes} />
            </label>
            <label className="field">
              <span>Frame rate</span>
              <Seg value={fps} options={[24, 25, 30, 50, 60].map((f) => ({ id: f, label: `${f}` }))} onChange={setFps} />
            </label>
            <label className="field">
              <span>Quality</span>
              <Seg value={quality} options={QUALITY.map((q) => ({ id: q.id, label: q.label }))} onChange={setQuality} />
            </label>
            <label className="field">
              <span>Format</span>
              <Seg value={format.id} options={formats.map((f) => ({ id: f.id, label: f.label }))} onChange={setFmt} />
            </label>
            <div className="summary">
              <div>
                <small>Output</small>
                <b>
                  {size.w}×{size.h}
                </b>
              </div>
              <div>
                <small>Length</small>
                <b>{formatTime(dur, fps)}</b>
              </div>
              <div>
                <small>Estimated size</small>
                <b>{formatBytes(est)}</b>
              </div>
            </div>
            <button className="primary big" disabled={dur <= 0} onClick={start}>
              Export now
            </button>
          </>
        )}
      </div>
    </div>
  );
}

export function AboutDialog() {
  const open = useStore((s) => s.ui.aboutOpen);
  if (!open) return null;
  const keys: [string, string][] = [
    ['Space', 'Play or pause'],
    ['S or Ctrl+B', 'Split at playhead'],
    ['Delete', 'Delete selected clip'],
    ['Ctrl+D', 'Duplicate clip'],
    ['Ctrl+Z', 'Undo'],
    ['Ctrl+Shift+Z', 'Redo'],
    ['K', 'Keyframe at playhead'],
    ['M', 'Add marker'],
    ['Left and Right', 'Step one frame'],
    ['Home and End', 'Jump to start or end'],
    ['Ctrl+E', 'Export'],
    ['Ctrl + mouse wheel', 'Zoom the timeline'],
  ];
  return (
    <div className="modal-bg" onClick={() => store.setUI({ aboutOpen: false })}>
      <div className="modal about" onClick={(e) => e.stopPropagation()}>
        <img src="./icon-256.png" alt="Codexus Motion" />
        <h2>Codexus Motion</h2>
        <p className="muted">
          Version 1.0.0 · {platformName()} · by Codexus Technologies
        </p>
        <h4>Keyboard shortcuts</h4>
        <table>
          <tbody>
            {keys.map(([k, v]) => (
              <tr key={k}>
                <td>
                  <kbd>{k}</kbd>
                </td>
                <td>{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <button className="primary" onClick={() => store.setUI({ aboutOpen: false })}>
          Close
        </button>
      </div>
    </div>
  );
}
