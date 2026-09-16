import React, { useCallback, useEffect, useRef, useState } from 'react';
import { GameEngine, GameStats } from './engine/GameEngine';
import { PersistenceService, UserData } from './engine/PersistenceService';
import { ShipPreview } from './components/ShipPreview';
import { Brand, Button, Controls, Metric, Modal, PreviewBoundary, WorldArt } from './components/Interface';
import { MusicManager } from './engine/MusicManager';
import { CONFIG } from './engine/constants';
import { createWorld, parseWorldCode } from './engine/WorldProfile';

const LIVERIES = [
  { name: 'Ceramic', skin: '#c3ced8', accentColor: '#d79a64' },
  { name: 'Basalt', skin: '#454e56', accentColor: '#b3c1bb' },
  { name: 'Fieldwork', skin: '#66786a', accentColor: '#d5c5a5' },
  { name: 'Oxide', skin: '#9b6957', accentColor: '#d5d0c5' },
];
const INITIAL: GameStats = { health: 100, maxHealth: 100, fuel: 100, maxFuel: 100, points: 0, speed: 0, alt: 0, dist: 0, warning: '', isCrashing: false, statusMessage: '', clearance: 0, boosting: false };
type Screen = 'mission' | 'hangar' | 'playing' | 'result';
const number = (n: number) => Math.floor(n).toLocaleString();

export default function App() {
  const [user, setUser] = useState<UserData | null>(() => PersistenceService.getCurrentUser());
  const [callsign, setCallsign] = useState('');
  const [screen, setScreen] = useState<Screen>('mission');
  const [world, setWorld] = useState(() => createWorld(CONFIG.terrain.seed ?? undefined));
  const [code, setCode] = useState(world.code);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [codeError, setCodeError] = useState('');
  const [manual, setManual] = useState(false);
  const [paused, setPaused] = useState(false);
  const [ready, setReady] = useState(false);
  const [stats, setStats] = useState(INITIAL);
  const [region, setRegion] = useState('Departure zone');
  const [reason, setReason] = useState('');
  const [earned, setEarned] = useState(0);
  const container = useRef<HTMLDivElement>(null);
  const reticle = useRef<HTMLDivElement>(null);
  const engine = useRef<GameEngine | null>(null);
  const pauseRef = useRef(false);
  const finish = useRef<(reason: string) => void>(() => { });
  const heading = useRef<HTMLHeadingElement>(null);
  const pause = useCallback((value: boolean) => {
    pauseRef.current = value; engine.current?.setPaused(value); setPaused(value);
  }, []);
  useEffect(() => { heading.current?.focus(); }, [screen, !!user]);
  useEffect(() => {
    if (screen !== 'playing') return;
    const key = (e: KeyboardEvent) => {
      // The native dialog owns Escape while paused, avoiding a double toggle.
      if (e.key === 'Escape' && !e.repeat && !pauseRef.current) { e.preventDefault(); pause(true); }
    };
    const blur = () => pause(true);
    window.addEventListener('keydown', key); window.addEventListener('blur', blur);
    return () => { window.removeEventListener('keydown', key); window.removeEventListener('blur', blur); };
  }, [screen, pause]);
  useEffect(() => {
    if (screen !== 'playing' || !container.current || !user) return;
    let disposed = false, completed = false, frame = 0;
    let game: GameEngine | undefined;
    const music = new MusicManager();
    try {
      game = new GameEngine(container.current, user.upgrades, world);
      engine.current = game;
      music.start();
      game.onAim = (x, y, visible) => {
        if (!reticle.current) return;
        Object.assign(reticle.current.style, { left: x + '%', top: y + '%', visibility: visible ? 'visible' : 'hidden' });
      };
      game.onBiomeChange = setRegion;
      game.onUpdateStats = s => { if (!disposed) { setStats(s); setReady(true); } };
      finish.current = message => {
        if (disposed || completed || !game) return;
        completed = true;
        const credits = Math.floor(game.points);
        const updated = { ...user, totalPoints: user.totalPoints + credits };
        PersistenceService.saveUser(updated); setUser(updated);
        setEarned(credits); setReason(message); setScreen('result'); pause(false);
      };
      game.onGameOver = message => finish.current(message);
      const animate = () => { if (disposed || completed) return; if (!pauseRef.current) game!.animate(); frame = requestAnimationFrame(animate); };
      frame = requestAnimationFrame(animate);
    } catch (e) {
      console.error('Flight initialization failed', e);
      setError('The flight renderer could not start. Check that WebGL is enabled, then try again.'); setScreen('mission');
    }
    return () => { disposed = true; cancelAnimationFrame(frame); music.stop(); game?.dispose(); engine.current = null; finish.current = () => { }; };
    // Pilot and equipment are a launch snapshot; banking credits must not restart the engine.
  }, [screen, world]);
  const launch = () => { setStats(INITIAL); setRegion('Departure zone'); setReady(false); setError(''); pause(false); setScreen('playing'); };
  const save = (updated: UserData) => { PersistenceService.saveUser(updated); setUser(updated); };
  const nextWorld = () => { const next = createWorld(); setWorld(next); setCode(next.code); setError(''); setCodeError(''); setNotice('New destination prepared.'); };
  const applyCode = (e: React.FormEvent) => {
    e.preventDefault(); const seed = parseWorldCode(code.trim());
    if (seed === null) { setCodeError('Enter an 8-character world code using 0–9 and A–F.'); return; }
    const next = createWorld(seed); setWorld(next); setCode(next.code); setError(''); setCodeError(''); setNotice('Destination loaded.');
  };
  const logout = () => { PersistenceService.logout(); setUser(null); setCallsign(''); setScreen('mission'); setNotice(''); };

  if (!user) return <div className="login-layout">
    <section className="login-story">
      <Brand />
      <div>
        <p className="eyebrow">Low-altitude exploration</p>
        <h1>Beyond<br />known airspace.</h1>
        <p className="lead">One craft. Uncharted terrain.<br />Find your line across a new world.</p>
      </div>
      <span className="label">Procedural worlds / Precision flight</span>
      <div className="login-orbit" aria-hidden="true" />
    </section>
    <main className="login-entry">
      <form className="entry-form" onSubmit={e => { e.preventDefault(); if (callsign.trim()) { setUser(PersistenceService.login(callsign.trim())); setScreen('mission'); } }}>
        <p className="eyebrow">Pilot access</p>
        <h2>Prepare for departure.</h2>
        <p className="muted">Enter a callsign to create or resume your local pilot profile.</p>
        <label htmlFor="callsign">Callsign</label>
        <input id="callsign" autoComplete="username" maxLength={24} required value={callsign} onChange={e => setCallsign(e.target.value)} placeholder="Your pilot name" />
        <Button variant="primary" type="submit" disabled={!callsign.trim()}>Continue <span aria-hidden="true">↗</span>
        </Button>
        <p className="fineprint">No account or password required. Progress is stored in this browser when local storage is available.</p>
      </form>
      <span className="login-footer">VOID RUNNER / FLIGHT OPERATIONS</span>
    </main>
  </div>;

  const level = user.upgrades.fuelEfficiency;
  const cost = CONFIG.upgrades.costs[level + 1];
  const saving = (n: number) => Math.round(n * CONFIG.fuel.upgradeEfficiency * 100);
  const activeLivery = LIVERIES.find(p => p.skin === user.upgrades.skin && p.accentColor === user.upgrades.accentColor)?.name ?? 'Custom';
  return <>
    {screen === 'playing' ? <main className="flight">
      <div className="flight-canvas" ref={container} />
      <div className="flight-vignette" />
      <div className="flight-top">
        <div>
          <p className="eyebrow">{world.name} / {world.code}</p>
          <p className="region">{region}</p>
        </div>
        <Button onClick={() => pause(true)}>Pause <kbd>Esc</kbd>
        </Button>
      </div>
      <div ref={reticle} className="flight-reticle" aria-hidden="true">
        <i />
        <b />
      </div>
      {!ready && <div className="flight-loading" role="status">Preparing terrain…</div>}
      <div className="flight-warning" role="status">{stats.warning || stats.statusMessage}</div>
      <div className="flight-bottom">
        <div className="instrument-cluster">
          <Metric label="Airspeed" value={number(stats.speed)} unit="km/h" />
          <Metric label="Ground clearance" value={number(Math.max(0, stats.clearance))} unit="m" />
          <span className="flight-mode">{stats.boosting ? 'Boost active' : 'Cruise'}</span>
        </div>
        <div className="flight-resources">
          <div className="flight-altitude">Altitude <span>{number(stats.alt)} m</span>
          </div>
          {CONFIG.fuel.enabled && <label>Plasma reserve <span>{Math.max(0, Math.round(stats.fuel / stats.maxFuel * 100))}%</span>
            <meter min="0" max={stats.maxFuel} low={stats.maxFuel * .25} value={Math.max(0, stats.fuel)} />
          </label>}
          <div className="flight-totals">
            <span>{(stats.dist / 1000).toFixed(2)} km</span>
            <span>{number(stats.points)} cr</span>
          </div>
        </div>
      </div>
      {paused && <Modal title="Flight paused" onClose={() => pause(false)}>
        <p className="muted">{world.name} · {world.code}</p>
        <Controls />
        <div className="dialog-actions">
          <Button variant="primary" onClick={() => pause(false)}>Resume flight</Button>
          <Button onClick={() => finish.current('Flight ended by pilot')}>End flight & bank credits</Button>
        </div>
        <p className="fineprint">Ending the flight saves earned credits and opens the flight report.</p>
      </Modal>}
    </main> : <div className="app-shell">
      <header className="app-header">
        <Brand />
        <nav aria-label="Primary">
          <Button variant="quiet" aria-current={screen === 'mission' ? 'page' : undefined} onClick={() => { setScreen('mission'); setNotice(''); }}>Mission</Button>
          <Button variant="quiet" aria-current={screen === 'hangar' ? 'page' : undefined} onClick={() => { setScreen('hangar'); setNotice(''); }}>Hangar</Button>
        </nav>
        <div className="pilot">
          <span>{user.username}<small>{number(user.totalPoints)} credits</small>
          </span>
          <Button variant="quiet" onClick={logout}>Switch pilot</Button>
        </div>
      </header>
      <main className="workspace">
        <div className="page-heading">
          <div>
            <p className="eyebrow">{screen === 'hangar' ? 'Aircraft & equipment' : screen === 'result' ? 'Post-flight assessment' : 'Flight operations'}</p>
            <h1 ref={heading} tabIndex={-1}>{screen === 'hangar' ? 'Your aircraft.' : screen === 'result' ? 'Flight report.' : 'Next departure.'}</h1>
          </div>
          <Button variant="quiet" onClick={() => setManual(true)}>Flight manual ↗</Button>
        </div>
        {error && <p className="message message--error" role="alert">{error}</p>}<div className="sr-only" role="status">{notice}</div>
        {screen === 'mission' && <div className="mission-grid">
          <section className="panel destination">
            <WorldArt world={world} />
            <div className="panel-body">
              <div className="section-heading">
                <div>
                  <p className="eyebrow">Selected destination</p>
                  <h2>{world.name}</h2>
                </div>
                <span className="tag">{world.kind}</span>
              </div>
              <p className="muted">{world.description}</p>
              <div className="destination-specs">
                <Metric label="Atmosphere" value={world.atmosphereLabel} />
                <Metric label="Surface regions" value={world.terrain.regions.join(' / ')} />
              </div>
              <div className="destination-actions">
                <Button variant="primary" onClick={launch}>Launch flight <span aria-hidden="true">↗</span>
                </Button>
                <Button onClick={nextWorld}>New destination</Button>
              </div>
            </div>
          </section>
          <aside className="mission-aside">
            <section className="panel panel-body">
              <p className="eyebrow">Flight readiness</p>
              <h2>Scout / 01</h2>
              <p className="muted">Low-altitude survey craft</p>
              <div className="readiness-row">
                <span>Livery</span>
                <strong>{activeLivery}</strong>
              </div>
              <div className="readiness-row">
                <span>Drive efficiency</span>
                <strong>Level {level} / 5</strong>
              </div>
              <Button className="full-width" onClick={() => setScreen('hangar')}>Configure aircraft →</Button>
            </section>
            <section className="panel panel-body">
              <h3>Revisit a world</h3>
              <p className="muted">Same code, same landscape. Save this code to return to this destination.</p>
              <form onSubmit={applyCode}>
                <label htmlFor="world-code">World code <small>Generator v{world.version}</small>
                </label>
                <div className="inline-field">
                  <input id="world-code" value={code} maxLength={8} spellCheck={false} autoComplete="off" aria-invalid={!!codeError} aria-describedby={codeError ? 'code-error' : undefined} onChange={e => setCode(e.target.value.toUpperCase())} />
                  <Button type="submit">Load</Button>
                </div>
                {codeError && <p id="code-error" className="field-error" role="alert">{codeError}</p>}
              </form>
            </section>
            <p className="aside-note">Stay low. Read the terrain. Bank credits through distance{CONFIG.fuel.enabled ? ' and plasma pickups' : ''}.</p>
          </aside>
        </div>}
        {screen === 'hangar' && <div className="hangar-grid">
          <section className="panel aircraft-panel">
            <div className="panel-body section-heading">
              <div>
                <p className="eyebrow">Survey platform</p>
                <h2>Scout / 01</h2>
              </div>
              <span className="tag">{activeLivery}</span>
            </div>
            <PreviewBoundary>
              <ShipPreview skinColor={user.upgrades.skin} accentColor={user.upgrades.accentColor} height={350} />
            </PreviewBoundary>
            <div className="panel-body">
              <div className="section-heading">
                <h3>Hull finish</h3>
                <span className="muted">Included</span>
              </div>
              <div className="liveries">{LIVERIES.map(p => <button key={p.name} className="livery" aria-pressed={activeLivery === p.name} onClick={() => { save({ ...user, upgrades: { ...user.upgrades, skin: p.skin, accentColor: p.accentColor } }); setNotice(p.name + ' finish applied.'); }}>
                <span className="swatch" style={{ background: 'linear-gradient(135deg, ' + p.skin + ' 65%, ' + p.accentColor + ' 65%)' }} />{p.name}</button>)}</div>
            </div>
          </section>
          <aside className="mission-aside">
            <section className="panel panel-body">
              <div className="section-heading">
                <p className="eyebrow">Propulsion module</p>
                <span className="tag">{level} / 5</span>
              </div>
              <h2>Drive efficiency</h2>
              <p className="muted">Reduce plasma consumption without changing how your aircraft handles.</p>
              <div className="upgrade-levels" aria-label={'Level ' + level + ' of 5'}>{[1, 2, 3, 4, 5].map(n => <span key={n} className={n <= level ? 'filled' : ''} />)}</div>
              <div className="upgrade-comparison">
                <Metric label="Current reduction" value={saving(level)} unit="%" />{level < 5 && <Metric label="Next reduction" value={saving(level + 1)} unit="%" />}</div>
              <Button variant="primary" className="full-width" disabled={level === 5 || !CONFIG.fuel.enabled || user.totalPoints < cost} onClick={() => { if (level >= 5 || user.totalPoints < cost) return; save({ ...user, totalPoints: user.totalPoints - cost, upgrades: { ...user.upgrades, fuelEfficiency: level + 1 } }); setNotice('Drive efficiency upgraded to level ' + (level + 1) + '.'); }}>{level === 5 ? 'Fully upgraded' : 'Upgrade · ' + number(cost) + ' cr'}</Button>
              <p className="fineprint">{!CONFIG.fuel.enabled ? 'Plasma is disabled for this build.' : level === 5 ? 'Maximum drive efficiency installed.' : user.totalPoints < cost ? number(cost - user.totalPoints) + ' more credits required.' : 'Balance after upgrade: ' + number(user.totalPoints - cost) + ' credits.'}</p>
            </section>
            <section className="panel panel-body">
              <h3>Designed for exploration</h3>
              <p className="muted">Bank into turns, brake before a ridge, and boost through open terrain. Hull contact ends the flight.</p>
              <Button onClick={() => setScreen('mission')}>Return to mission →</Button>
            </section>
          </aside>
        </div>}
        {screen === 'result' && <section className="panel report">
          <div className="report-visual">
            <WorldArt world={world} />
            <div className="panel-body">
              <p className="eyebrow">Destination</p>
              <h2>{world.name}</h2>
              <p className="mono muted">{world.code}</p>
            </div>
          </div>
          <div className="report-content">
            <span className="tag">Flight complete</span>
            <h2>{reason === 'Flight ended by pilot' ? 'Back on the ground.' : 'Flight concluded.'}</h2>
            <p className="muted">{reason.toLowerCase().replace(/^./, s => s.toUpperCase())}</p>
            <div className="report-metrics">
              <Metric label="Distance covered" value={(stats.dist / 1000).toFixed(2)} unit="km" />
              <Metric label="Credits earned" value={'+' + number(earned)} />
              <Metric label="Available balance" value={number(user.totalPoints)} unit="cr" />
            </div>
            <div className="dialog-actions">
              <Button variant="primary" onClick={launch}>Fly this world again ↗</Button>
              <Button onClick={() => { nextWorld(); setScreen('mission'); }}>Explore a new world</Button>
              <Button variant="quiet" onClick={() => setScreen('hangar')}>Review aircraft →</Button>
            </div>
          </div>
        </section>}
      </main>
      <footer className="app-footer">
        <span>VOID RUNNER <span className="footer-divider">/</span> Flight division</span>
        <span>Local pilot profile · World generator v{world.version}</span>
      </footer>
    </div>}
    {manual && <Modal title="Flight manual" onClose={() => setManual(false)}>
      <p className="muted">The aircraft advances automatically. Bank to turn and use pitch to follow the terrain.</p>
      <Controls />
      <p className="fineprint">Maintain ground clearance and stay below {CONFIG.altitude.warningThreshold} m altitude. Above {CONFIG.altitude.criticalThreshold} m, you have {CONFIG.altitude.criticalTimeout} seconds to descend. Terrain contact ends the flight.{CONFIG.fuel.enabled && ' Collect plasma markers to replenish fuel and earn credits.'} The flight marker shows your heading; weapons are not installed.</p>
      <Button variant="primary" onClick={() => setManual(false)}>Understood</Button>
    </Modal>}
  </>;
}
