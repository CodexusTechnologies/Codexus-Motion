import { useRef, type ReactNode } from 'react';
import { store } from '../core/store';

/** Slider that records a single undo step per drag. */
export function Slider({
  label,
  value,
  min,
  max,
  step = 0.01,
  onChange,
  format,
  reset,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number, record: boolean) => void;
  format?: (v: number) => string;
  reset?: number;
}) {
  const dragging = useRef(false);
  return (
    <label className="ctl">
      <span className="ctl-label" onDoubleClick={() => reset !== undefined && onChange(reset, true)} title={reset !== undefined ? 'Double click to reset' : undefined}>
        {label}
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onPointerDown={() => {
          dragging.current = true;
          store.beginGesture();
        }}
        onPointerUp={() => {
          dragging.current = false;
          store.endGesture();
        }}
        onChange={(e) => onChange(parseFloat(e.target.value), !dragging.current)}
        style={{ ['--p' as any]: `${((value - min) / (max - min)) * 100}%` }}
      />
      <span className="ctl-val">{format ? format(value) : value.toFixed(2)}</span>
    </label>
  );
}

export function Section({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="sec">
      <header>
        <h4>{title}</h4>
        {right}
      </header>
      {children}
    </section>
  );
}

export function Seg<T extends string | number>({ value, options, onChange }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="seg">
      {options.map((o) => (
        <button key={String(o.id)} className={o.id === value ? 'on' : ''} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="toggle">
      <span>{label}</span>
      <button className={value ? 'sw on' : 'sw'} onClick={() => onChange(!value)} aria-pressed={value}>
        <i />
      </button>
    </label>
  );
}
