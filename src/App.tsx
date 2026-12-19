import { useEffect, useState } from 'react';
import { store, useStore } from './core/store';
import { importFiles } from './core/media';
import { engine } from './engine/renderer';
import { TopBar } from './ui/TopBar';
import { LeftPanel, TABS } from './ui/LeftPanel';
import { Preview, Transport } from './ui/Preview';
import { Timeline, TimelineToolbar } from './ui/Timeline';
import { Inspector } from './ui/Inspector';
import { AboutDialog, CaptionsDialog, ExportDialog } from './ui/Dialogs';
import { Icon } from './ui/icons';

function useMobile() {
  const q = '(max-width: 860px)';
  const [m, setM] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const on = () => setM(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return m;
}

export function App() {
  const mobile = useMobile();
  const toast = useStore((s) => s.ui.toast);
  const sheet = useStore((s) => s.ui.sheet);
  const selected = useStore((s) => s.ui.selectedId);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (k === ' ') {
        e.preventDefault();
        engine.toggle();
      } else if (mod && k === 'z') {
        e.preventDefault();
        e.shiftKey ? store.redo() : store.undo();
      } else if (mod && k === 'y') {
        e.preventDefault();
        store.redo();
      } else if (mod && e.altKey && k === 'c') {
        e.preventDefault();
        store.copyStyle();
      } else if (mod && e.altKey && k === 'v') {
        e.preventDefault();
        store.pasteStyle();
      } else if (mod && k === 'd') {
        e.preventDefault();
        store.duplicateSelected();
      } else if (mod && k === 'e') {
        e.preventDefault();
        store.setUI({ exportOpen: true });
      } else if ((mod && k === 'b') || (!mod && k === 's')) {
        e.preventDefault();
        store.split();
      } else if (k === 'delete' || k === 'backspace') store.deleteSelected();
      else if (k === 'm') store.toggleMarker();
      else if (k === 'k' && store.ui.selectedId) store.toggleKeyframe(store.ui.selectedId);
      else if (k === 'arrowleft') store.setTime(store.time - (e.shiftKey ? 1 : 1 / store.project.fps));
      else if (k === 'arrowright') store.setTime(store.time + (e.shiftKey ? 1 : 1 / store.project.fps));
      else if (k === 'home') store.setTime(0);
      else if (k === 'end') store.setTime(store.duration());
      else if (k === 'escape') store.setUI({ selectedId: null, sheet: null });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div
      className={`app ${mobile ? 'mobile' : 'desktop'}`}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.relatedTarget === null) setDragging(false);
      }}
      onDrop={(e) => {
        setDragging(false);
        if (e.defaultPrevented) return;
        if (e.dataTransfer.files.length) {
          e.preventDefault();
          importFiles(e.dataTransfer.files, true);
        }
      }}
    >
      <TopBar />
      {mobile ? (
        <>
          <main className="m-main">
            <Preview />
            <Transport />
          </main>
          <TimelineToolbar />
          <Timeline />
          <nav className="m-tabs">
            {TABS.map((t) => (
              <button key={t.id} className={sheet === t.id ? 'on' : ''} onClick={() => store.setUI({ leftTab: t.id, sheet: sheet === t.id ? null : t.id })}>
                <Icon name={t.icon} size={20} />
                <span>{t.label}</span>
              </button>
            ))}
            <button className={sheet === 'edit' ? 'on' : ''} onClick={() => store.setUI({ sheet: sheet === 'edit' ? null : 'edit' })}>
              <Icon name="edit" size={20} />
              <span>{selected ? 'Edit' : 'Project'}</span>
            </button>
          </nav>
          {sheet && (
            <div className="sheet">
              <div className="sheet-grip" onClick={() => store.setUI({ sheet: null })}>
                <i />
              </div>
              {sheet === 'edit' ? <Inspector /> : <LeftPanel mobile />}
            </div>
          )}
        </>
      ) : (
        <>
          <div className="workspace">
            <LeftPanel />
            <main className="center">
              <Preview />
              <Transport />
            </main>
            <Inspector />
          </div>
          <TimelineToolbar />
          <Timeline />
        </>
      )}
      {dragging && <div className="dropzone">Drop to import into Codexus Motion</div>}
      {toast && <div className="toast">{toast}</div>}
      <ExportDialog />
      <AboutDialog />
      <CaptionsDialog />
    </div>
  );
}
