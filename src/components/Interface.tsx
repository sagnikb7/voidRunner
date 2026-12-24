import React, { useEffect, useRef } from 'react';
export { WorldPreview as WorldArt } from './WorldPreview';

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
    <svg width="32" height="32" viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <g>
        <path fill="#66ccff" opacity="0.9" d="M21.5 46h5L24 56z" />
        <path fill="currentColor" d="M32 7L28 21L26.5 31L9 37V32H6V47H9V43.5L20 40.5V46H28V41.5L32 43.5Z" />
        <path fill="#20688f" d="M32 16L29.2 25.5H32Z" />
      </g>
      <g transform="translate(64 0) scale(-1 1)">
        <path fill="#66ccff" opacity="0.9" d="M21.5 46h5L24 56z" />
        <path fill="currentColor" d="M32 7L28 21L26.5 31L9 37V32H6V47H9V43.5L20 40.5V46H28V41.5L32 43.5Z" />
        <path fill="#20688f" d="M32 16L29.2 25.5H32Z" />
      </g>
    </svg>
    <span className="brand__title">VoidRunner</span>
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
export function Controls({ invertWSPitch = false }: { invertWSPitch?: boolean } = {}) {
  return <dl className="controls">
    <div>
      <dt>{invertWSPitch ? 'Pitch down / up' : 'Pitch up / down'}</dt>
      <dd>
        <kbd>W</kbd> <kbd>S</kbd>
      </dd>
    </div>
    <div>
      <dt>Arrow pitch up / down</dt>
      <dd>
        <kbd>↑</kbd> <kbd>↓</kbd>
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
    <div>
      <dt>Fullscreen</dt>
      <dd>
        <kbd>F</kbd>
      </dd>
    </div>
  </dl>;
}
