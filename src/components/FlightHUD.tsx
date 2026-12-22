import React, { useEffect, useRef, useState } from 'react';
import { TriangleAlert, Gauge, Zap, Radio, Volume2, VolumeX } from 'lucide-react';
import { CONFIG } from '../engine/constants';
import type { GameStats } from '../engine/GameEngine';
import type { RadioTrack } from '../engine/MusicManager';

export function FlightWarning({ warning, motion }: { warning: string; motion: boolean }) {
  const message = warning.startsWith('PULL UP') ? 'Pull up' : warning.startsWith('PULL BACK') ? 'Descend now' : warning.includes('HIGH ALTITUDE') ? 'High altitude · descend' : warning;
  return <div className="flight-warning" data-motion={motion} role="status" aria-atomic="true">{message && <><TriangleAlert size={17} aria-hidden="true" /><span>{message}</span></>}</div>;
}

export function FlightRadio({ track, enabled, onToggle, className = '' }: {
  track: RadioTrack | null;
  enabled: boolean;
  onToggle: () => void;
  className?: string;
}) {
  return <div className={`flight-radio ${className}`.trim()} role="group" aria-label="Flight radio">
    <Radio size={17} aria-hidden="true" />
    <div className="flight-radio__copy">
      <span className="flight-radio__status">{enabled ? 'Flight radio · On' : 'Flight radio · Off'}</span>
      <strong title={track?.title ?? 'Selecting a track'} aria-live="polite" aria-atomic="true">{track?.title ?? 'Selecting a track'}</strong>
    </div>
    <button type="button" className="flight-radio__toggle" aria-label={enabled ? 'Turn music off' : 'Turn music on'} title={enabled ? 'Turn music off' : 'Turn music on'} aria-pressed={enabled} onClick={onToggle}>
      {enabled ? <Volume2 size={17} aria-hidden="true" /> : <VolumeX size={17} aria-hidden="true" />}
    </button>
  </div>;
}

import type { TowerTelemetry } from '../engine/PlasmaRecharger';

/** Compact heading-up circular radar showing active plasma tower bearing, distance, and expiry pulse. */
export function FlightRadar({ tower }: { tower: TowerTelemetry | null }) {
  const maxRange = CONFIG.plasmaRecharger.spawning.maxDistance;
  const cx = 42;
  const cy = 42;
  const maxR = 34;

  let blipX = cx;
  let blipY = cy;
  let clamped = false;
  let distLabel = 'No signal';
  let ariaLabel = 'Plasma radar: no active tower';

  if (tower && tower.active) {
    const rad = (tower.bearingDeg * Math.PI) / 180;
    const norm = Math.min(1, tower.distance / maxRange);
    clamped = tower.distance > maxRange;
    const r = Math.max(6, norm * maxR);
    blipX = cx + Math.sin(rad) * r;
    blipY = cy - Math.cos(rad) * r;
    distLabel = `${Math.round(tower.distance)} m`;
    const side = tower.bearingDeg > 6 ? 'right' : tower.bearingDeg < -6 ? 'left' : 'ahead';
    ariaLabel = `Plasma tower ${Math.abs(Math.round(tower.bearingDeg))} degrees ${side}, ${distLabel}${tower.expiring ? ', expiring soon' : ''}`;
  }

  return (
    <div className="hud-radar" data-expiring={!!tower?.expiring} role="img" aria-label={ariaLabel}>
      <svg viewBox="0 0 84 84" className="hud-radar__svg" aria-hidden="true">
        <circle cx={cx} cy={cy} r={maxR} className="hud-radar__ring" />
        <circle cx={cx} cy={cy} r={maxR * 0.5} className="hud-radar__ring hud-radar__ring--inner" />
        <line x1={cx} y1={cy - maxR} x2={cx} y2={cy + maxR} className="hud-radar__axis" />
        <line x1={cx - maxR} y1={cy} x2={cx + maxR} y2={cy} className="hud-radar__axis" />
        {/* Ship heading chevron (always up) */}
        <path d={`M${cx} ${cy - 6} L${cx + 4} ${cy + 4} L${cx} ${cy + 2} L${cx - 4} ${cy + 4} Z`} className="hud-radar__ship" />
        {tower?.active && (
          clamped ? (
            <circle cx={blipX} cy={blipY} r="4.2" className="hud-radar__blip hud-radar__blip--edge" />
          ) : (
            <polygon
              points={`${blipX},${blipY - 5} ${blipX + 4.5},${blipY} ${blipX},${blipY + 5} ${blipX - 4.5},${blipY}`}
              className="hud-radar__blip"
            />
          )
        )}
      </svg>
      <div className="hud-radar__legend">
        <span className="hud-radar__swatch" aria-hidden="true" />
        <span>{tower?.active ? distLabel : 'No signal'}</span>
      </div>
    </div>
  );
}

/** Numeric readouts are sampled; safety cues always use current telemetry. */
export function FlightHUD({ stats, fuelEnabled, track, musicEnabled, onToggleMusic }: {
  stats: GameStats;
  fuelEnabled: boolean;
  track: RadioTrack | null;
  musicEnabled: boolean;
  onToggleMusic: () => void;
}) {
  const latest = useRef(stats);
  latest.current = stats;
  const [speed, setSpeed] = useState(0);
  const [altitude, setAltitude] = useState(() => Math.round(stats.alt / 5) * 5);
  useEffect(() => {
    // 10 Hz sampling feels snappy during NOS boost and braking without noisy React churn.
    let tick = 0;
    const timer = window.setInterval(() => {
      setSpeed(Math.max(0, Math.round(latest.current.speed)));
      if (++tick % 2 === 0) setAltitude(Math.round(latest.current.alt));
    }, 100);
    return () => window.clearInterval(timer);
  }, []);
  const reserve = Math.max(0, Math.min(1, stats.fuel / Math.max(1, stats.maxFuel)));
  const clearance = Math.max(0, Math.min(100, stats.clearance));
  const clearanceZone = clearance < 15 ? 'danger' : clearance < 30 ? 'warn' : 'safe';
  const altZone = altitude >= CONFIG.altitude.criticalThreshold
    ? 'critical'
    : altitude >= CONFIG.altitude.warningThreshold
      ? 'warn'
      : 'safe';
  const distanceLabel = stats.dist >= 1000 ? `${(stats.dist / 1000).toFixed(1)} km` : `${Math.round(stats.dist)} m`;
  return <section className="flight-deck" aria-label="Flight instruments">
    <div className="hud-pod hud-navigation">
      <div className="hud-speed">
        <span className="hud-label hud-label--icon"><Gauge aria-hidden="true" />Airspeed</span>
        <div><strong>{speed}</strong><small>km/h</small></div>
        <div className="hud-altitude" data-alt-zone={altZone}>
          <span>Alt</span>
          <span>{altitude}{altitude >= 110 && <small> / {CONFIG.altitude.warningThreshold}</small>} <small>m</small></span>
        </div>
      </div>
      <div className="hud-terrain" data-warning={!!stats.warning} data-clearance={clearanceZone}>
        <span className="hud-label">{stats.isCrashing ? 'Impact' : stats.boosting ? 'Boost' : 'Cruise'}</span>
        <meter aria-label="Ground clearance in metres, scale capped at 100" min={0} max={100} low={15} high={30} optimum={100} value={clearance} />
        <div className="hud-terrain-meta hud-caption">
          <span>Clearance</span>
          <span aria-label={`Distance ${distanceLabel}`}>{distanceLabel}</span>
        </div>
      </div>
      <FlightRadar tower={stats.tower} />
    </div>
    <div className="hud-pod hud-systems">
      {fuelEnabled && <div className="hud-reserve" data-low={reserve <= .25}>
        <span className="hud-label hud-label--icon"><Zap aria-hidden="true" />Plasma</span>
        <meter aria-label="Plasma reserve" id="plasma-meter" min={0} max={1} low={.25} optimum={1} value={reserve} />
        <span className="hud-caption" role="status">{stats.statusMessage || (reserve <= .25 ? 'Low reserve' : 'Online')}</span>
      </div>}
      <FlightRadio track={track} enabled={musicEnabled} onToggle={onToggleMusic} className="flight-radio--hud" />
    </div>
    <span className="hud-pause-hint">Press ESC to pause</span>
  </section>;
}
