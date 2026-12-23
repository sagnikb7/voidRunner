import { useCallback, useEffect, useState } from 'react';

type FullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
  webkitFullscreenEnabled?: boolean;
};

type FullscreenElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

const getDocument = () => document as FullscreenDocument;

function currentFullscreenElement(): Element | null {
  const d = getDocument();
  return d.fullscreenElement ?? d.webkitFullscreenElement ?? null;
}

function fullscreenSupported(): boolean {
  if (typeof document === 'undefined') return false;
  const d = getDocument();
  const el = document.documentElement as FullscreenElement;
  const enabled = d.fullscreenEnabled ?? d.webkitFullscreenEnabled ?? false;
  return enabled && (typeof el.requestFullscreen === 'function' || typeof el.webkitRequestFullscreen === 'function');
}

/** Tracks document fullscreen state (including browser-side exits) and toggles it safely. */
export function useFullscreen() {
  const [supported] = useState(fullscreenSupported);
  const [active, setActive] = useState(() => currentFullscreenElement() !== null);

  useEffect(() => {
    const sync = () => setActive(currentFullscreenElement() !== null);
    const events = ['fullscreenchange', 'webkitfullscreenchange'];
    events.forEach(name => document.addEventListener(name, sync));
    sync();
    return () => events.forEach(name => document.removeEventListener(name, sync));
  }, []);

  const toggle = useCallback(() => {
    const d = getDocument();
    const el = document.documentElement as FullscreenElement;
    const run = async () => {
      if (currentFullscreenElement()) {
        if (typeof d.exitFullscreen === 'function') await d.exitFullscreen();
        else await d.webkitExitFullscreen?.();
      } else if (typeof el.requestFullscreen === 'function') {
        await el.requestFullscreen();
      } else {
        await el.webkitRequestFullscreen?.();
      }
    };
    // Rejections (blocked gesture, unsupported environment) leave state to the change event.
    void run().catch(() => {});
  }, []);

  return { active, supported, toggle };
}
