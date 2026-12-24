import React, { useEffect, useRef, useState } from 'react';
import { Gauge } from 'lucide-react';
import { Button } from './Interface';
import { Upgrades } from '../engine/PersistenceService';
import { SandboxEngine, SandboxStats } from '../engine/SandboxEngine';
import { SANDBOX_STEPS } from '../engine/SandboxTutorial';

const INITIAL_SANDBOX_STATS: SandboxStats = {
  speedKmh: 292,
  mode: 'Cruise',
  boosting: false,
  tutorial: {
    stepIndex: 0,
    totalSteps: SANDBOX_STEPS.length,
    currentStep: SANDBOX_STEPS[0],
    progress: 0,
    justVerified: false,
    completed: false,
  },
};

/**
 * Crash-free open-space orbital test range shown during new pilot onboarding
 * (and optionally replayable from the Flight manual).
 */
export function FlightSandbox({ upgrades, invertWSPitch = false, onExit }: { upgrades: Upgrades; invertWSPitch?: boolean; onExit: () => void }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<SandboxEngine | null>(null);
  const invertRef = useRef(invertWSPitch);
  invertRef.current = invertWSPitch;
  const [stats, setStats] = useState<SandboxStats>(INITIAL_SANDBOX_STATS);
  const [webglError, setWebglError] = useState(false);

  useEffect(() => {
    engineRef.current?.setInvertWSPitch(invertWSPitch);
  }, [invertWSPitch]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    let disposed = false;
    let frame = 0;
    let engine: SandboxEngine | null = null;

    const start = () => {
      if (disposed) return;
      try {
        engine = new SandboxEngine(el, upgrades, { invertWSPitch: invertRef.current });
        engineRef.current = engine;
        engine.onUpdateStats = (next) => {
          if (!disposed) setStats(next);
        };
        const loop = () => {
          if (disposed) return;
          engine?.animate();
          frame = requestAnimationFrame(loop);
        };
        frame = requestAnimationFrame(loop);
      } catch (err) {
        console.error('Sandbox initialization failed', err);
        setWebglError(true);
      }
    };

    const boot = requestAnimationFrame(start);
    return () => {
      disposed = true;
      cancelAnimationFrame(boot);
      cancelAnimationFrame(frame);
      if (engineRef.current === engine) engineRef.current = null;
      engine?.dispose();
    };
  }, [upgrades]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.repeat) {
        e.preventDefault();
        onExit();
      } else if (e.key === 'Enter' && !e.repeat && stats.tutorial.completed) {
        e.preventDefault();
        onExit();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onExit, stats.tutorial.completed]);

  const { tutorial } = stats;
  const step = tutorial.currentStep;

  return (
    <main className="sandbox" data-boosting={stats.boosting}>
      <div className="flight-canvas" ref={containerRef} />
      <div className="flight-vignette" />

      <header className="sandbox-top">
        <div className="sandbox-badge">
          <span className="sandbox-kicker">Flight test range · No collision</span>
          <div className="sandbox-steps" aria-label={`Step ${Math.min(tutorial.stepIndex + 1, tutorial.totalSteps)} of ${tutorial.totalSteps}`}>
            {SANDBOX_STEPS.map((s, i) => (
              <span
                key={s.id}
                className="sandbox-step-bar"
                data-state={
                  tutorial.completed || i < tutorial.stepIndex
                    ? 'done'
                    : i === tutorial.stepIndex
                      ? 'active'
                      : 'pending'
                }
              />
            ))}
          </div>
        </div>
        <Button
          variant={tutorial.completed ? 'primary' : 'quiet'}
          className="sandbox-exit"
          onClick={onExit}
        >
          {tutorial.completed ? <>Enter flight deck <span aria-hidden="true">↗</span></> : 'Skip orientation'}
        </Button>
      </header>

      <aside className="sandbox-telemetry" aria-label="Airspeed">
        <span className="sandbox-telemetry__label"><Gauge size={12} aria-hidden="true" />Airspeed</span>
        <div className="sandbox-telemetry__row">
          <strong>{Math.round(stats.speedKmh / 5) * 5}</strong>
          <small>km/h</small>
          <span className="sandbox-telemetry__mode" data-mode={stats.mode.toLowerCase()}>{stats.mode}</span>
        </div>
      </aside>

      {webglError ? (
        <section className="sandbox-prompt" role="status">
          <span className="sandbox-prompt__step">WebGL unavailable</span>
          <h2>Orientation skipped</h2>
          <p>Graphics hardware could not initialize the orbital range.</p>
          <Button variant="primary" onClick={onExit}>Enter flight deck <span aria-hidden="true">↗</span></Button>
        </section>
      ) : tutorial.completed ? (
        <section className="sandbox-prompt sandbox-prompt--done" role="status" aria-live="polite">
          <span className="sandbox-prompt__step">05 / 05 · Verified</span>
          <h2>All flight controls confirmed</h2>
          <p>Keep flying the test range as long as you like, or head to the flight deck for your first planet drop.</p>
          <Button variant="primary" onClick={onExit}>Enter flight deck <span aria-hidden="true">↗</span></Button>
        </section>
      ) : step ? (
        <section className="sandbox-prompt" role="status" aria-live="polite" data-verified={tutorial.justVerified}>
          <div className="sandbox-prompt__head">
            <span className="sandbox-prompt__step">
              {String(tutorial.stepIndex + 1).padStart(2, '0')} / {String(tutorial.totalSteps).padStart(2, '0')}
              {tutorial.justVerified ? ' · Verified' : ''}
            </span>
            <div className="sandbox-prompt__keys">
              {step.keys.map((k) => <kbd key={k}>{k}</kbd>)}
            </div>
          </div>
          <h2>{step.title}</h2>
          <p>{step.hint}</p>
          <div className="sandbox-progress" aria-hidden="true">
            <i style={{ transform: `scaleX(${tutorial.progress})` }} />
          </div>
        </section>
      ) : null}
    </main>
  );
}
