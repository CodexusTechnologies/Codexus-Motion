import { store, useStore, newProject } from '../core/store';
import { ASPECTS } from '../core/presets';
import { newProjectReset, openProjectFile, projectFileBlob } from '../core/media';
import { saveBlob } from '../engine/platform';
import { Icon } from './icons';

export function TopBar() {
  const name = useStore((s) => s.project.name);
  const w = useStore((s) => s.project.width);
  const h = useStore((s) => s.project.height);
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const aspect = ASPECTS.find((a) => a.w === w && a.h === h)?.id || 'custom';

  return (
    <header className="topbar">
      <div className="brand" onClick={() => store.setUI({ aboutOpen: true })} title="About Codexus Motion">
        <img src="./icon-192.png" alt="" />
        <div>
          <b>Codexus Motion</b>
          <small>by Codexus Technologies</small>
        </div>
      </div>
      <div className="menu">
        <button
          className="ghost"
          title="New project"
          onClick={() => {
            if (store.project.clips.length && !confirm('Start a new project? The current project will be closed.')) return;
            newProjectReset(newProject());
          }}
        >
          <Icon name="file" /> <span className="hide-sm">New</span>
        </button>
        <button className="ghost" title="Open project file" onClick={openProjectFile}>
          <Icon name="folder" /> <span className="hide-sm">Open</span>
        </button>
        <button
          className="ghost"
          title="Save project file"
          onClick={async () => store.toast(await saveBlob(projectFileBlob(), `${store.project.name || 'Project'}.cxmotion`))}
        >
          <Icon name="save" /> <span className="hide-sm">Save</span>
        </button>
      </div>
      <input
        className="pname"
        value={name}
        onChange={(e) => store.update((p) => (p.name = e.target.value), false)}
        onBlur={() => store.update(() => {}, false)}
        aria-label="Project name"
      />
      <div className="spacer" />
      <select
        className="aspect"
        value={aspect}
        title="Canvas ratio"
        onChange={(e) => {
          const a = ASPECTS.find((x) => x.id === e.target.value);
          if (a) store.update((p) => ((p.width = a.w), (p.height = a.h)));
        }}
      >
        {ASPECTS.map((a) => (
          <option key={a.id} value={a.id}>
            {a.name} · {a.hint}
          </option>
        ))}
        {aspect === 'custom' && <option value="custom">Custom</option>}
      </select>
      <button className="icon" disabled={!canUndo} onClick={() => store.undo()} title="Undo (Ctrl+Z)">
        <Icon name="undo" />
      </button>
      <button className="icon" disabled={!canRedo} onClick={() => store.redo()} title="Redo (Ctrl+Shift+Z)">
        <Icon name="redo" />
      </button>
      <button className="primary" onClick={() => store.setUI({ exportOpen: true })}>
        <Icon name="export" /> Export
      </button>
    </header>
  );
}
