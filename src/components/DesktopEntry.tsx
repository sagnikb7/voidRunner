import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Brand } from './Interface';

const MIN_PLAY_WIDTH = 900;
const TOUCH_ONLY = '(any-pointer: coarse) and (any-hover: none)';

export function supportsDesktopPlay(width: number, touchOnly: boolean): boolean {
  return width >= MIN_PLAY_WIDTH && !touchOnly;
}

export function DesktopEntry({ children }: { children: ReactNode }) {
  const [admitted, setAdmitted] = useState(() =>
    supportsDesktopPlay(window.innerWidth, window.matchMedia(TOUCH_ONLY).matches)
  );

  useEffect(() => {
    if (admitted) return;
    const input = window.matchMedia(TOUCH_ONLY);
    const check = () => {
      if (supportsDesktopPlay(window.innerWidth, input.matches)) setAdmitted(true);
    };
    window.addEventListener('resize', check);
    input.addEventListener('change', check);
    check();
    return () => {
      window.removeEventListener('resize', check);
      input.removeEventListener('change', check);
    };
  }, [admitted]);

  if (admitted) return children;

  return (
    <main className="desktop-entry" aria-labelledby="desktop-entry-title">
      <div className="desktop-entry__notice">
        <Brand />
        <h1 id="desktop-entry-title">Fly on a laptop or desktop</h1>
        <p>VoidRunner is built for keyboard flight. Open this page on a laptop or desktop to take off.</p>
        <p className="muted">Already on a computer? Widen your browser window to continue.</p>
      </div>
    </main>
  );
}
