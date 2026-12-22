import React, { useId } from 'react';
import { CONFIG } from '../engine/constants';
import type { TelemetrySample } from '../engine/FlightRecord';

export type OutcomeTone = 'crash' | 'plasma' | 'atmosphere' | 'ended';

export function getOutcomeMeta(reason: string): {
  title: string;
  label: string;
  tone: OutcomeTone;
} {
  const upper = reason.toUpperCase();
  if (upper.includes('CRASHED')) {
    return { title: 'Terrain impact', label: 'Hull loss', tone: 'crash' };
  }
  if (upper.includes('PLASMA')) {
    return { title: 'Plasma depleted', label: 'Flameout', tone: 'plasma' };
  }
  if (upper.includes('ATMOSPHERE')) {
    return { title: 'Lost in upper atmosphere', label: 'Altitude breach', tone: 'atmosphere' };
  }
  return { title: 'Flight ended', label: 'Pilot termination', tone: 'ended' };
}

function formatDuration(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  return `${Math.floor(clamped / 60)}:${String(clamped % 60).padStart(2, '0')}`;
}

function TelemetryTrace({
  title,
  unit,
  color,
  values,
  refValue,
  refLabel,
  peakValue,
  durationSeconds,
}: {
  title: string;
  unit: string;
  color: string;
  values: number[];
  refValue: number;
  refLabel: string;
  peakValue: number;
  durationSeconds: number;
}) {
  const gradId = useId().replace(/:/g, '');
  const w = 320;
  const h = 76;
  const padTop = 8;
  const padBottom = 2;
  const maxVal = Math.max(refValue * 1.15, peakValue * 1.06, ...values, 10);
  const minVal = Math.min(0, ...values);
  const span = Math.max(1, maxVal - minVal);
  const toY = (v: number) => h - padBottom - ((v - minVal) / span) * (h - padTop - padBottom);
  const toX = (i: number) => (values.length <= 1 ? w / 2 : (i / (values.length - 1)) * w);

  let peakIdx = 0;
  for (let i = 1; i < values.length; i++) {
    if (values[i] > values[peakIdx]) peakIdx = i;
  }
  const peakX = toX(peakIdx);
  const peakY = toY(values[peakIdx] ?? 0);

  const linePts = values.map((v, i) => `${toX(i).toFixed(1)},${toY(v).toFixed(1)}`).join(' ');
  const areaPts = values.length > 1
    ? `0,${h - padBottom} ${linePts} ${w},${h - padBottom}`
    : '';
  const refY = toY(refValue);

  return (
    <div className="report-chart">
      <div className="report-chart__head">
        <div className="report-chart__title">
          <span>{title}</span>
          <span className="report-chart__ref-caption">{refLabel}</span>
        </div>
        <strong>
          {Math.round(peakValue)} <small>{unit} peak</small>
        </strong>
      </div>
      <div className="report-chart__well">
        <svg
          viewBox={`0 0 ${w} ${h}`}
          preserveAspectRatio="none"
          className="report-chart__svg"
          role="img"
          aria-label={`${title} profile, peak ${Math.round(peakValue)} ${unit}`}
        >
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity="0.26" />
              <stop offset="100%" stopColor={color} stopOpacity="0.01" />
            </linearGradient>
          </defs>
          <line x1={0} y1={refY} x2={w} y2={refY} className="report-chart__ref" vectorEffect="non-scaling-stroke" />
          {values.length > 1 && (
            <line
              x1={peakX}
              y1={peakY}
              x2={peakX}
              y2={h - padBottom}
              className="report-chart__peak-guide"
              stroke={color}
              vectorEffect="non-scaling-stroke"
            />
          )}
          {areaPts && <polygon points={areaPts} fill={`url(#${gradId})`} />}
          {values.length > 1 && (
            <polyline
              points={linePts}
              fill="none"
              stroke={color}
              strokeWidth="1.75"
              strokeLinejoin="round"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>
        {values.length > 0 && (
          <span
            className="report-chart__peak-dot"
            style={{
              left: `${(peakX / w) * 100}%`,
              top: `${(peakY / h) * 100}%`,
              background: color,
            }}
            aria-hidden="true"
          />
        )}
      </div>
      <div className="report-chart__axis" aria-hidden="true">
        <span>0:00</span>
        <span>{formatDuration(durationSeconds)}</span>
      </div>
    </div>
  );
}

export function FlightReportCharts({
  samples,
  peakSpeed,
  highestAltitude,
  durationSeconds,
}: {
  samples: TelemetrySample[];
  peakSpeed: number;
  highestAltitude: number;
  durationSeconds: number;
}) {
  if (samples.length === 0) return null;
  const endTime = Math.max(durationSeconds, samples[samples.length - 1]?.t ?? 0);
  const cruiseKmh = Math.round(CONFIG.speed.cruise * CONFIG.shipControls.forwardScale * 60 * 3.6);
  return (
    <div className="report-charts">
      <TelemetryTrace
        title="Airspeed"
        unit="km/h"
        color="#66ccff"
        values={samples.map(s => s.speed)}
        refValue={cruiseKmh}
        refLabel={`${cruiseKmh} cruise`}
        peakValue={peakSpeed}
        durationSeconds={endTime}
      />
      <TelemetryTrace
        title="Altitude"
        unit="m"
        color="#e1b782"
        values={samples.map(s => s.alt)}
        refValue={150}
        refLabel="150 limit"
        peakValue={highestAltitude}
        durationSeconds={endTime}
      />
    </div>
  );
}
