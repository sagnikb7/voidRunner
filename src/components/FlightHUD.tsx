import React, { useEffect, useRef, useState } from 'react';
import { Pause, TriangleAlert, Gauge, Zap } from 'lucide-react';
import type { GameStats } from '../engine/GameEngine';
import { Button } from './Interface';

export function FlightWarning({ warning, motion }: { warning: string; motion: boolean }) {
  const message = warning.startsWith('PULL UP') ? 'Pull up' : warning.startsWith('PULL BACK') ? 'Descend now' : warning.includes('HIGH ALTITUDE') ? 'High altitude · descend' : warning;
  return <div className="flight-warning" data-motion={motion} role="status" aria-atomic="true">{message && <><TriangleAlert size={17} aria-hidden="true" /><span>{message}</span></>}</div>;
}

/** Numeric readouts are sampled; safety cues always use current telemetry. */
export function FlightHUD({ stats, fuelEnabled, onPause }: { stats: GameStats; fuelEnabled: boolean; onPause: () => void }) {
  const latest = useRef(stats);
  latest.current = stats;
  const [speed, setSpeed] = useState(0);
  const [altitude, setAltitude] = useState(() => Math.round(stats.alt / 5) * 5);
  useEffect(() => {
    let tick = 0;
    const timer = window.setInterval(() => {
      setSpeed(Math.max(0, Math.round(latest.current.speed / 5) * 5));
      if (++tick % 2 === 0) setAltitude(Math.round(latest.current.alt / 5) * 5);
    }, 250);
    return () => window.clearInterval(timer);
  }, []);
  const reserve = Math.max(0, Math.min(1, stats.fuel / Math.max(1, stats.maxFuel)));
  const clearance = Math.max(0, Math.min(100, stats.clearance));
  return <section className="flight-deck" aria-label="Flight instruments">
    <div className="hud-pod hud-navigation">
      <div className="hud-speed"><span className="hud-label hud-label--icon"><Gauge aria-hidden="true" />Airspeed</span><div><strong>{speed}</strong><small>km/h</small></div><div className="hud-altitude"><span>Alt</span><span>{altitude} <small>m</small></span></div></div>
      <div className="hud-terrain" data-warning={!!stats.warning}>
        <span className="hud-label">{stats.isCrashing ? 'Impact' : stats.boosting ? 'Boost' : 'Cruise'}</span>
        <meter aria-label="Ground clearance in metres, scale capped at 100" min={0} max={100} low={25} optimum={100} value={clearance} />
        <span className="hud-caption">Ground clearance</span>
      </div>
    </div>
    <div className="hud-pod hud-systems">
      {fuelEnabled && <div className="hud-reserve" data-low={reserve <= .25}>
        <span className="hud-label hud-label--icon"><Zap aria-hidden="true" />Plasma</span>
        <meter aria-label="Plasma reserve" id="plasma-meter" min={0} max={1} low={.25} optimum={1} value={reserve} />
        <span className="hud-caption" role="status">{stats.statusMessage || (reserve <= .25 ? 'Low reserve' : 'Online')}</span>
      </div>}
      <Button variant="quiet" className="hud-pause" aria-label="Pause flight" title="Pause flight (Esc)" onClick={onPause}><Pause size={16} aria-hidden="true" />Pause</Button>
    </div>
  </section>;
}
