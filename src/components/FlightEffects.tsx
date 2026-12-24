import React from 'react';
import { CONFIG } from '../engine/constants';
import { GameStats } from '../engine/GameEngine';
export type EffectsLevel = 'off' | 'low' | 'standard';
export const effectsGain = (level: EffectsLevel) => level === 'off' ? 0 : level === 'low' ? .35 : 1;
const SPEED_TO_KMH = CONFIG.shipControls.forwardScale * 60 * 3.6;
const STREAK_START_KMH = CONFIG.speed.cruise * SPEED_TO_KMH * 0.92;
const STREAK_SPAN_KMH = Math.max(1, CONFIG.speed.max * SPEED_TO_KMH - STREAK_START_KMH);
export function FlightEffects({ stats, level }: { stats: GameStats; level: EffectsLevel }) {
  const gain = effectsGain(level);
  const danger = stats.warning ? Math.min(.55, .2 + Math.max(0, 35 - stats.clearance) / 70) * gain : 0;
  const speed = Math.max(0, Math.min(1, (stats.speed - STREAK_START_KMH) / STREAK_SPAN_KMH));
  const proximity = Math.max(0, Math.min(1, 1 - stats.clearance / 100));
  return <div className="flight-effects" aria-hidden="true">
    <div className="danger-vignette" data-active={danger > 0} style={{ opacity: danger }} />
    <svg className="peripheral-streaks" viewBox="0 0 1000 600" preserveAspectRatio="none" style={{ opacity: stats.isCrashing ? 0 : speed * (.12 + proximity * .2) * gain }}>
      {[45, 130, 225, 375, 470, 555].map((y, i) => <g key={y} style={{ animationDelay: `${i * -.11}s` }}>
        <path d={`M 110 ${300 + (y - 300) * .65} L -30 ${y}`} />
        <path d={`M 890 ${300 + (y - 300) * .65} L 1030 ${y}`} />
      </g>)}
    </svg>
  </div>;
}
export function EffectsControl({ value, onChange }: { value: EffectsLevel; onChange: (level: EffectsLevel) => void }) {
  return <div className="effects-control" role="group" aria-label="Flight effects intensity"><span className="label">Flight effects</span><div>
    {(['off', 'low', 'standard'] as const).map(level => <button type="button" className="button button--secondary" aria-pressed={value === level} key={level} onClick={() => onChange(level)}>{level[0].toUpperCase() + level.slice(1)}</button>)}
  </div></div>;
}
export function InvertPitchControl({ value, onChange }: { value: boolean; onChange: (enabled: boolean) => void }) {
  return <div className="effects-control" role="group" aria-label="Invert W/S pitch">
    <span className="label">Invert W/S pitch</span>
    <div>
      <button type="button" className="button button--secondary" aria-pressed={!value} onClick={() => onChange(false)}>Standard</button>
      <button type="button" className="button button--secondary" aria-pressed={value} onClick={() => onChange(true)}>Inverted</button>
    </div>
    <span className="settings-hint">{value ? 'S pulls up · W pushes down · Arrows unchanged' : 'W pulls up · S pushes down · Arrows unchanged'}</span>
  </div>;
}
