import React from 'react';
import { Flame, BatteryWarning, Orbit, Flag } from 'lucide-react';
import type { TelemetrySample } from '../engine/FlightRecord';

export type OutcomeTone = 'crash' | 'plasma' | 'atmosphere' | 'ended';

export function getOutcomeMeta(reason: string): {
  title: string;
  label: string;
  tone: OutcomeTone;
  Icon: typeof Flame;
} {
  const upper = reason.toUpperCase();
  if (upper.includes('CRASHED')) {
    return { title: 'Terrain impact', label: 'Hull loss', tone: 'crash', Icon: Flame };
  }
  if (upper.includes('PLASMA')) {
    return { title: 'Plasma depleted', label: 'Flameout', tone: 'plasma', Icon: BatteryWarning };
  }
  if (upper.includes('ATMOSPHERE')) {
    return { title: 'Lost in upper atmosphere', label: 'Altitude breach', tone: 'atmosphere', Icon: Orbit };
  }
  return { title: 'Flight ended', label: 'Pilot termination', tone: 'ended', Icon: Flag };
}

function SparkChart({
  title,
  unit,
  color,
  values,
  refValue,
  refLabel,
  peakValue,
}: {
  title: string;
  unit: string;
  color: string;
  values: number[];
  refValue: number;
  refLabel: string;
  peakValue: number;
}) {
  const w = 220;
  const h = 58;
  const pad = 4;
  const maxVal = Math.max(refValue * 1.1, peakValue, ...values, 10);
  const minVal = Math.min(0, ...values);
  const span = Math.max(1, maxVal - minVal);
  const toY = (v: number) => h - pad - ((v - minVal) / span) * (h - pad * 2);
  const toX = (i: number) => (values.length <= 1 ? w / 2 : pad + (i / (values.length - 1)) * (w - pad * 2));

  const linePts = values.map((v, i) => `${toX(i).toFixed(1)},${toY(v).toFixed(1)}`).join(' ');
  const areaPts = values.length > 1
    ? `${toX(0).toFixed(1)},${h - pad} ${linePts} ${toX(values.length - 1).toFixed(1)},${h - pad}`
    : '';
  const refY = toY(refValue);

  return (
    <div className="report-chart">
      <div className="report-chart__head">
        <span>{title}</span>
        <strong>{Math.round(peakValue)} <small>{unit} peak</small></strong>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="report-chart__svg" role="img" aria-label={`${title} profile, peak ${Math.round(peakValue)} ${unit}`}>
        <line x1={pad} y1={refY} x2={w - pad} y2={refY} className="report-chart__ref" />
        <text x={w - pad} y={Math.max(9, refY - 3)} textAnchor="end" className="report-chart__ref-label">{refLabel}</text>
        {areaPts && <polygon points={areaPts} fill={color} fillOpacity="0.14" />}
        {values.length > 1 && <polyline points={linePts} fill="none" stroke={color} strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" />}
        {values.length === 1 && <circle cx={toX(0)} cy={toY(values[0])} r="2.5" fill={color} />}
      </svg>
    </div>
  );
}

export function FlightReportCharts({
  samples,
  peakSpeed,
  highestAltitude,
}: {
  samples: TelemetrySample[];
  peakSpeed: number;
  highestAltitude: number;
}) {
  if (samples.length === 0) return null;
  return (
    <div className="report-charts">
      <SparkChart
        title="Airspeed"
        unit="km/h"
        color="#66ccff"
        values={samples.map(s => s.speed)}
        refValue={360}
        refLabel="360 cruise"
        peakValue={peakSpeed}
      />
      <SparkChart
        title="Altitude"
        unit="m"
        color="#e5a93c"
        values={samples.map(s => s.alt)}
        refValue={150}
        refLabel="150 limit"
        peakValue={highestAltitude}
      />
    </div>
  );
}
