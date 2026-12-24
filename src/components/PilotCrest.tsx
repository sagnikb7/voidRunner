import React from 'react';
import {
  Compass, Orbit, Zap, Flame, Mountain, Radar, Shield,
  Rocket, Plane, Navigation, Telescope, Star, Moon, Sun, Globe,
  Hexagon, Diamond, Crosshair, Wind, Sparkles, Anchor, Satellite, Layers,
} from 'lucide-react';
import type { PilotCrestData, CrestIconId } from '../engine/PersistenceService';

function CrestGlyph({ icon, size }: { icon: CrestIconId; size: number }) {
  if (icon === 'scout') {
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <path fill="currentColor" d="M32 7L28 21L26.5 31L9 37V32H6V47H9V43.5L20 40.5V46H28V41.5L32 43.5Z" />
        <path fill="currentColor" transform="translate(64 0) scale(-1 1)" d="M32 7L28 21L26.5 31L9 37V32H6V47H9V43.5L20 40.5V46H28V41.5L32 43.5Z" />
      </svg>
    );
  }
  const strokeWidth = 1.85;
  switch (icon) {
    case 'compass': return <Compass size={size} strokeWidth={strokeWidth} aria-hidden="true" />;
    case 'orbit': return <Orbit size={size} strokeWidth={strokeWidth} aria-hidden="true" />;
    case 'zap': return <Zap size={size} strokeWidth={strokeWidth} aria-hidden="true" />;
    case 'flame': return <Flame size={size} strokeWidth={strokeWidth} aria-hidden="true" />;
    case 'mountain': return <Mountain size={size} strokeWidth={strokeWidth} aria-hidden="true" />;
    case 'radar': return <Radar size={size} strokeWidth={strokeWidth} aria-hidden="true" />;
    case 'shield': return <Shield size={size} strokeWidth={strokeWidth} aria-hidden="true" />;
    case 'rocket': return <Rocket size={size} strokeWidth={strokeWidth} aria-hidden="true" />;
    case 'plane': return <Plane size={size} strokeWidth={strokeWidth} aria-hidden="true" />;
    case 'navigation': return <Navigation size={size} strokeWidth={strokeWidth} aria-hidden="true" />;
    case 'telescope': return <Telescope size={size} strokeWidth={strokeWidth} aria-hidden="true" />;
    case 'star': return <Star size={size} strokeWidth={strokeWidth} aria-hidden="true" />;
    case 'moon': return <Moon size={size} strokeWidth={strokeWidth} aria-hidden="true" />;
    case 'sun': return <Sun size={size} strokeWidth={strokeWidth} aria-hidden="true" />;
    case 'globe': return <Globe size={size} strokeWidth={strokeWidth} aria-hidden="true" />;
    case 'hexagon': return <Hexagon size={size} strokeWidth={strokeWidth} aria-hidden="true" />;
    case 'diamond': return <Diamond size={size} strokeWidth={strokeWidth} aria-hidden="true" />;
    case 'crosshair': return <Crosshair size={size} strokeWidth={strokeWidth} aria-hidden="true" />;
    case 'wind': return <Wind size={size} strokeWidth={strokeWidth} aria-hidden="true" />;
    case 'sparkles': return <Sparkles size={size} strokeWidth={strokeWidth} aria-hidden="true" />;
    case 'anchor': return <Anchor size={size} strokeWidth={strokeWidth} aria-hidden="true" />;
    case 'satellite': return <Satellite size={size} strokeWidth={strokeWidth} aria-hidden="true" />;
    case 'layers': return <Layers size={size} strokeWidth={strokeWidth} aria-hidden="true" />;
  }
}

/** Circular pilot coat-of-arms rendered from persisted JSON crest data. */
export function PilotCrest({
  crest,
  size = 32,
  className = '',
}: {
  crest: PilotCrestData;
  size?: number;
  className?: string;
}) {
  return (
    <span
      className={`pilot-crest ${className}`.trim()}
      style={{
        width: size,
        height: size,
        background: crest.bg,
        color: crest.fg,
        borderColor: crest.ring,
      }}
      aria-hidden="true"
    >
      <CrestGlyph icon={crest.icon} size={Math.round(size * 0.56)} />
    </span>
  );
}
