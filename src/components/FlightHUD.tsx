import React, { useEffect, useRef, useState } from 'react';
import { TriangleAlert, OctagonAlert, Atom, Zap, Radio, Volume2, VolumeX } from 'lucide-react';
import { CONFIG } from '../engine/constants';
import type { GameStats } from '../engine/GameEngine';
import type { RadioTrack } from '../engine/MusicManager';

type AlertItem = { id: string; tone: 'danger' | 'warning'; text: string };

function buildFlightAlerts(warning: string, stats?: GameStats): AlertItem[] {
  const alerts: AlertItem[] = [];
  if (warning) {
    if (warning.startsWith('PULL UP')) {
      alerts.push({ id: 'pull-up', tone: 'danger', text: 'Pull up' });
    } else if (warning.startsWith('PULL BACK')) {
      const secMatch = warning.match(/(\d+(?:\.\d+)?s)/);
      alerts.push({ id: 'descend', tone: 'danger', text: secMatch ? `Descend now · ${secMatch[1]}` : 'Descend now' });
    } else if (warning.includes('HIGH ALTITUDE')) {
      alerts.push({ id: 'high-alt', tone: 'warning', text: 'High altitude · 3× drain' });
    } else {
      alerts.push({ id: 'generic', tone: 'danger', text: warning });
    }
  }
  if (stats && !stats.isCrashing && stats.entryProgress >= 0.72) {
    const reservePct = Math.round(Math.max(0, Math.min(100, (stats.fuel / Math.max(1, stats.maxFuel)) * 100)));
    if (reservePct <= 10) {
      alerts.push({ id: 'plasma-crit', tone: 'danger', text: `Plasma critical · ${reservePct}%` });
    } else if (reservePct <= 25) {
      alerts.push({ id: 'plasma-low', tone: 'warning', text: `Plasma low · ${reservePct}%` });
    }
    if (stats.tower?.active && stats.tower.expiring) {
      alerts.push({ id: 'tower-exp', tone: 'warning', text: 'Tower expiring' });
    }
  }
  // Danger alerts always lead; yellow advisories stream neatly beneath when overlapping.
  alerts.sort((a, b) => (a.tone === b.tone ? 0 : a.tone === 'danger' ? -1 : 1));
  return alerts;
}

export function FlightWarning({ warning, stats, motion }: { warning: string; stats?: GameStats; motion: boolean }) {
  const alerts = buildFlightAlerts(warning, stats);
  const primary = alerts[0];
  const secondary = alerts[1];
  return (
    <div className="flight-warning" data-motion={motion} data-tone={primary?.tone ?? 'none'} role="status" aria-atomic="true">
      {primary && (
        <>
          <div className="flight-alert" data-tone={primary.tone}>
            {primary.tone === 'danger'
              ? <OctagonAlert size={14} strokeWidth={1.85} aria-hidden="true" />
              : <TriangleAlert size={14} strokeWidth={1.85} aria-hidden="true" />}
            <span>{primary.text}</span>
          </div>
          {secondary && (
            <div className="flight-alert flight-alert--secondary" data-tone={secondary.tone}>
              <span>{secondary.text}</span>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function FlightRadio({ track, enabled, onToggle, className = '', compact = false }: {
  track: RadioTrack | null;
  enabled: boolean;
  onToggle: () => void;
  className?: string;
  compact?: boolean;
}) {
  const trackTitle = compact && !enabled ? 'Muted' : track?.title ?? 'Selecting a track';
  return <div className={`flight-radio ${className}`.trim()} role="group" aria-label="Flight radio">
    {!compact && <Radio size={15} strokeWidth={1.65} aria-hidden="true" />}
    <div className="flight-radio__copy">
      <span className="flight-radio__status">{compact ? 'Flight radio' : enabled ? 'Flight radio · On' : 'Flight radio · Off'}</span>
      <strong title={trackTitle} aria-live="polite" aria-atomic="true">{trackTitle}</strong>
    </div>
    <button type="button" className="flight-radio__toggle" aria-label={enabled ? 'Turn music off' : 'Turn music on'} title={enabled ? 'Turn music off' : 'Turn music on'} aria-pressed={enabled} onClick={onToggle}>
      {enabled ? <Volume2 size={15} strokeWidth={1.65} aria-hidden="true" /> : <VolumeX size={15} strokeWidth={1.65} aria-hidden="true" />}
    </button>
  </div>;
}

import type { TowerTelemetry } from '../engine/PlasmaRecharger';

const CARDINALS: { label: 'N' | 'E' | 'S' | 'W'; deg: number }[] = [
  { label: 'N', deg: 0 },
  { label: 'E', deg: 90 },
  { label: 'S', deg: 180 },
  { label: 'W', deg: 270 },
];
const COMPASS_TICKS = Array.from({ length: 12 }, (_, i) => i * 30);

/** Compact heading-up circular radar with rotating N/E/S/W compass dial and active plasma tower blip. */
export function FlightRadar({ tower, heading = 0 }: { tower: TowerTelemetry | null; heading?: number }) {
  const maxRange = CONFIG.plasmaRecharger.spawning.maxDistance;
  const cx = 48;
  const cy = 48;
  const maxR = 32;
  const labelR = 41.5;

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
    distLabel = tower.distance >= 1000 ? `${(tower.distance / 1000).toFixed(2)} km` : `${Math.round(tower.distance)} m`;
    const side = tower.bearingDeg > 6 ? 'right' : tower.bearingDeg < -6 ? 'left' : 'ahead';
    ariaLabel = `Plasma tower ${Math.abs(Math.round(tower.bearingDeg))} degrees ${side}, ${distLabel}${tower.expiring ? ', expiring soon' : ''}`;
  }

  return (
    <div className="hud-radar" data-expiring={!!tower?.expiring} role="img" aria-label={ariaLabel}>
      <svg viewBox="0 0 96 96" className="hud-radar__svg" aria-hidden="true">
        <circle cx={cx} cy={cy} r={maxR} className="hud-radar__ring" />
        <circle cx={cx} cy={cy} r={maxR * 0.5} className="hud-radar__ring hud-radar__ring--inner" />
        <line x1={cx} y1={cy - maxR} x2={cx} y2={cy + maxR} className="hud-radar__axis" />
        <line x1={cx - maxR} y1={cy} x2={cx + maxR} y2={cy} className="hud-radar__axis" />
        {/* Rotating compass bezel ticks (every 30°, major ticks on cardinals) */}
        <g transform={`rotate(${-heading} ${cx} ${cy})`}>
          {COMPASS_TICKS.map(deg => {
            const major = deg % 90 === 0;
            const rad = (deg * Math.PI) / 180;
            const r0 = maxR - (major ? 2.5 : 1.5);
            const r1 = maxR + (major ? 2.5 : 1.5);
            return (
              <line
                key={deg}
                x1={cx + Math.sin(rad) * r0}
                y1={cy - Math.cos(rad) * r0}
                x2={cx + Math.sin(rad) * r1}
                y2={cy - Math.cos(rad) * r1}
                className={deg === 0 ? 'hud-radar__tick hud-radar__tick--north' : major ? 'hud-radar__tick hud-radar__tick--major' : 'hud-radar__tick'}
              />
            );
          })}
        </g>
        {/* Upright N / E / S / W cardinal dial labels */}
        {CARDINALS.map(({ label, deg }) => {
          const rad = ((deg - heading) * Math.PI) / 180;
          const x = cx + Math.sin(rad) * labelR;
          const y = cy - Math.cos(rad) * labelR;
          return (
            <text
              key={label}
              x={x}
              y={y}
              textAnchor="middle"
              dominantBaseline="central"
              className={label === 'N' ? 'hud-radar__cardinal hud-radar__cardinal--north' : 'hud-radar__cardinal'}
            >
              {label}
            </text>
          );
        })}
        {/* Fixed ship heading lubber notch at 12 o'clock + center chevron */}
        <path d={`M${cx} ${cy - maxR - 0.5} L${cx - 2.2} ${cy - maxR - 4} L${cx + 2.2} ${cy - maxR - 4} Z`} className="hud-radar__lubber" />
        <path d={`M${cx} ${cy - 5.5} L${cx + 3.8} ${cy + 3.8} L${cx} ${cy + 1.8} L${cx - 3.8} ${cy + 3.8} Z`} className="hud-radar__ship" />
        {tower?.active && (
          clamped ? (
            <circle cx={blipX} cy={blipY} r="4" className="hud-radar__blip hud-radar__blip--edge" />
          ) : (
            <polygon
              points={`${blipX},${blipY - 4.8} ${blipX + 4.3},${blipY} ${blipX},${blipY + 4.8} ${blipX - 4.3},${blipY}`}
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
export function FlightHUD({ stats, fuelEnabled, track, musicEnabled, onToggleMusic, fullscreenActive, fullscreenSupported }: {
  stats: GameStats;
  fuelEnabled: boolean;
  track: RadioTrack | null;
  musicEnabled: boolean;
  onToggleMusic: () => void;
  fullscreenActive: boolean;
  fullscreenSupported: boolean;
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
  const clearance = Math.max(0, stats.clearance);
  const clearanceZone = clearance < 15 ? 'danger' : clearance < 30 ? 'warn' : 'safe';
  const altZone = altitude >= CONFIG.altitude.criticalThreshold
    ? 'critical'
    : altitude >= CONFIG.altitude.warningThreshold
      ? 'warn'
      : 'safe';
  const reservePct = Math.round(reserve * 100);
  const nos = stats.nos ?? { charge: 1, active: false, overheated: false, cooldownSeconds: 0 };
  const nosPct = Math.round(Math.max(0, Math.min(1, nos.charge)) * 100);
  const nosState = nos.overheated ? 'overheated' : nos.active ? 'active' : nos.charge < 0.995 ? 'cooling' : 'ready';
  const nosStatusText = nos.overheated
    ? `Overheat ${Math.max(0.1, (CONFIG.nos.overheatUnlockFraction - nos.charge) * CONFIG.nos.fullCooldownSeconds).toFixed(1)}s`
    : nos.active
      ? 'Engaged'
      : nos.charge < 0.995
        ? `Cooling ${nos.cooldownSeconds.toFixed(1)}s`
        : 'Ready';
  const navBooted = stats.entryProgress >= 0.44;
  const sysBooted = stats.entryProgress >= 0.72;
  const distanceLabel = stats.dist >= 1000 ? `${(stats.dist / 1000).toFixed(1)} km` : `${Math.round(stats.dist)} m`;
  return <section className="flight-deck" aria-label="Flight instruments">
    <div className="hud-pod hud-navigation" data-booted={navBooted}>
      <div className="hud-speed">
        <div className="hud-row-head">
          <span className="hud-label">Airspeed</span>
          <span className="hud-mode">{stats.isCrashing ? 'Impact' : stats.boosting ? 'Boost' : 'Cruise'}</span>
        </div>
        <div className="hud-instrument-value"><strong>{speed}</strong><small>km/h</small></div>
        <div className="hud-instrument-detail hud-altitude" data-alt-zone={altZone}>
          <span className="hud-label">Altitude</span>
          <span>{altitude}{altitude >= 110 && <small className="hud-altitude__limit"> / {CONFIG.altitude.warningThreshold}</small>} <small>m</small></span>
        </div>
      </div>
      <div className="hud-divider" aria-hidden="true" />
      <div className="hud-terrain" data-clearance={clearanceZone}>
        <span className="hud-label">Clearance</span>
        <div className="hud-instrument-value"><strong>{clearance}</strong><small>m</small></div>
        <div className="hud-clearance-bar" role="meter" aria-label="Ground clearance in metres"
          aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, clearance)} aria-valuetext={`${clearance} m`}>
          <span style={{ width: `${Math.min(100, clearance)}%` }} />
        </div>
        <div className="hud-instrument-detail">
          <span className="hud-label">Flown</span>
          <span>{distanceLabel}</span>
        </div>
      </div>
      <div className="hud-divider" aria-hidden="true" />
      <FlightRadar tower={stats.tower} heading={stats.heading} />
    </div>
    <div className="hud-pod hud-systems" data-booted={sysBooted}>
      {fuelEnabled && <div className="hud-power hud-reserve" data-low={reserve <= .25}>
        <span className="hud-label hud-label--icon"><Atom strokeWidth={1.7} aria-hidden="true" />Plasma</span>
        <div className="hud-instrument-value"><strong>{reservePct}</strong><small>%</small></div>
        <div className="hud-power-bar" role="meter" aria-label="Plasma reserve" aria-valuemin={0} aria-valuemax={100} aria-valuenow={reservePct}>
          <span style={{ width: `${reserve * 100}%` }} />
        </div>
        <span className="hud-power-status" role="status">{stats.statusMessage || (reserve <= .25 ? 'Low reserve' : '')}</span>
      </div>}
      {fuelEnabled && <div className="hud-divider" aria-hidden="true" />}
      <div className="hud-power hud-nos" data-nos-state={nosState}>
        <span className="hud-label hud-label--icon"><Zap strokeWidth={1.7} aria-hidden="true" />NOS</span>
        <div className="hud-instrument-value"><strong>{nosPct}</strong><small>%</small></div>
        <div className="hud-power-bar" role="progressbar" aria-label="NOS boost capacitor" aria-valuemin={0} aria-valuemax={100} aria-valuenow={nosPct}>
          <span style={{ width: `${nosPct}%` }} />
        </div>
        <span className="hud-power-status">{nosStatusText}</span>
      </div>
      <div className="hud-divider" aria-hidden="true" />
      <FlightRadio track={track} enabled={musicEnabled} onToggle={onToggleMusic} className="flight-radio--hud" compact />
    </div>
    <div className="hud-key-hints" data-booted={navBooted}>
      <span><kbd>ESC</kbd> Pause</span>
      {fullscreenSupported && <span><kbd>F</kbd> {fullscreenActive ? 'Exit fullscreen' : 'Fullscreen'}</span>}
    </div>
  </section>;
}
