import React, { useEffect, useRef } from 'react';
import { WorldProfile } from '../engine/WorldProfile';

export class PreviewBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed ? <div className="preview-fallback" role="status">
      <h3>3D preview unavailable</h3>
      <p className="muted">Enable WebGL to inspect the aircraft. You can still choose a hull finish below.</p>
    </div> : this.props.children;
  }
}

export function Button({ variant = 'secondary', className = '', ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'quiet' }) {
  return <button type="button" {...props} className={['button', 'button--' + variant, className].join(' ')} />;
}
export function Metric({ label, value, unit }: { label: string; value: React.ReactNode; unit?: string }) {
  return <div className="metric">
    <span className="label">{label}</span>
    <strong>{value} {unit && <small>{unit}</small>}</strong>
  </div>;
}
export function Brand() {
  return <span className="brand">
    <svg width="27" height="30" viewBox="0 0 27 30" fill="none" aria-hidden="true">
      <path d="M2 4L13.5 26 25 4M8 4L13.5 15 19 4" stroke="currentColor" strokeWidth="2" />
    </svg>
    <span>Void Runner<small>Flight division</small>
    </span>
  </span>;
}
export function Modal({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current!; d.showModal(); return () => d.close(); }, []);
  return <dialog ref={ref} className="modal" aria-labelledby="dialog-title" onCancel={e => { e.preventDefault(); onClose(); }}>
    <div className="section-heading">
      <h2 id="dialog-title">{title}</h2>
      <Button variant="quiet" aria-label="Close dialog" onClick={onClose}>Close ×</Button>
    </div>{children}</dialog>;
}
export function Controls() {
  return <dl className="controls">
    <div>
      <dt>Pitch up / down</dt>
      <dd>
        <kbd>W</kbd> <kbd>S</kbd>
      </dd>
    </div>
    <div>
      <dt>Bank & turn</dt>
      <dd>
        <kbd>A</kbd> <kbd>D</kbd>
      </dd>
    </div>
    <div>
      <dt>Rudder left / right</dt>
      <dd>
        <kbd>Q</kbd> <kbd>E</kbd>
      </dd>
    </div>
    <div>
      <dt>Boost</dt>
      <dd>
        <kbd>Shift</kbd>
      </dd>
    </div>
    <div>
      <dt>Air brake</dt>
      <dd>
        <kbd>Space</kbd>
      </dd>
    </div>
    <div>
      <dt>Pause flight</dt>
      <dd>
        <kbd>Esc</kbd>
      </dd>
    </div>
  </dl>;
}
export function WorldArt({ world }: { world: WorldProfile }) {
  return <div className={'world-art world-art--' + world.kind} aria-hidden="true">
    <div className="orbit orbit--one" />
    <div className="orbit orbit--two" />
    <div className="survey-planet" style={{ background: 'radial-gradient(circle at 28% 25%, ' + world.terrain.colors[2] + ', ' + world.terrain.colors[0] + ' 48%, #0c1115 85%)' }} />
    <span className="art-coordinate">{world.code.slice(0, 4)} / {world.code.slice(4)}<br />Surface survey · 01</span>
    <span className="art-caption">{world.classification}</span>
  </div>;
}
