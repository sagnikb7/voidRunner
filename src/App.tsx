import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Compass, Plane, BookOpen, ArrowUpRight, Shuffle, User, Route, Coins, Gauge, Mountain, Timer, Zap, FileText, RotateCcw } from 'lucide-react';
import { FlightRecord } from './engine/FlightRecord';
import { FlightHUD, FlightRadio, FlightWarning } from './components/FlightHUD';
import { FlightEffects, EffectsControl, EffectsLevel, effectsGain } from './components/FlightEffects';
import { GameEngine, GameStats } from './engine/GameEngine';
import { PersistenceService, UserData } from './engine/PersistenceService';
import { ShipPreview } from './components/ShipPreview';
import { Brand, Button, Controls, Metric, Modal, PreviewBoundary, WorldArt } from './components/Interface';
import { MusicManager, RADIO_TRACKS } from './engine/MusicManager';
import type { RadioTrack } from './engine/MusicManager';
import { CONFIG } from './engine/constants';
import { createWorld, discoverWorld, parseWorldCode } from './engine/WorldProfile';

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
  const [effects, setEffects] = useState<EffectsLevel>('standard');
  const effectsRef = useRef(effects);
  effectsRef.current = effects;
  useEffect(() => { engine.current?.setEffectsIntensity(effectsGain(effects)); }, [effects]);
  const [stats, setStats] = useState(INITIAL);
  const [musicEnabled, setMusicEnabled] = useState(true);
  const musicEnabledRef = useRef(musicEnabled);
  musicEnabledRef.current = musicEnabled;
  const [radioTrack, setRadioTrack] = useState<RadioTrack | null>(null);
  const [region, setRegion] = useState('Departure zone');
  const [reason, setReason] = useState('');
  const [earned, setEarned] = useState(0);
  const [record, setRecord] = useState(() => new FlightRecord().snapshot());
  const container = useRef<HTMLDivElement>(null);
  const reticle = useRef<HTMLDivElement>(null);
  const engine = useRef<GameEngine | null>(null);
  const musicManager = useRef<MusicManager | null>(null);
  const pauseRef = useRef(false);
  const finish = useRef<(reason: string) => void>(() => { });
  const heading = useRef<HTMLHeadingElement>(null);
  const pause = useCallback((value: boolean) => {
    pauseRef.current = value; engine.current?.setPaused(value); setPaused(value);
  }, []);
  useEffect(() => { musicManager.current?.setEnabled(musicEnabled); }, [musicEnabled]);
  useEffect(() => {
    const frame = requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, [screen, !!user]);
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
    const flightContainer = container.current;
    let disposed = false, completed = false, frame = 0;
    let game: GameEngine | undefined;
    const music = new MusicManager(RADIO_TRACKS, setRadioTrack);
    musicManager.current = music;
    const initialize = () => {
    if (disposed) return;
    try {
      game = new GameEngine(flightContainer, user.upgrades, world);
      engine.current = game;
      game.setEffectsIntensity(effectsGain(effectsRef.current));
      music.start(musicEnabledRef.current);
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
        setRecord(game.flightRecord.snapshot());
        setEarned(credits); setReason(message); setScreen('result'); pause(false);
      };
      game.onGameOver = message => finish.current(message);
      const animate = () => { if (disposed || completed) return; if (!pauseRef.current) game!.animate(); frame = requestAnimationFrame(animate); };
      frame = requestAnimationFrame(animate);
    } catch (e) {
      console.error('Flight initialization failed', e);
      setError('The flight renderer could not start. Check that WebGL is enabled, then try again.'); setScreen('mission');
    }
    };
    // Allow the loading state to paint before synchronous WebGL/terrain setup.
    let startupFrame = requestAnimationFrame(() => { startupFrame = requestAnimationFrame(initialize); });
    return () => { disposed = true; cancelAnimationFrame(startupFrame); cancelAnimationFrame(frame); music.stop(); if (musicManager.current === music) musicManager.current = null; game?.dispose(); engine.current = null; finish.current = () => { }; };
    // Pilot and equipment are a launch snapshot; banking credits must not restart the engine.
  }, [screen, world]);
  const launch = () => { setStats(INITIAL); setRegion('Departure zone'); setReady(false); setError(''); pause(false); setScreen('playing'); };
  const save = (updated: UserData) => { PersistenceService.saveUser(updated); setUser(updated); };
  const nextWorld = () => { const next = discoverWorld(world); setWorld(next); setCode(next.code); setError(''); setCodeError(''); setNotice('New destination prepared.'); };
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
        <h1>Beyond<br />known airspace.</h1>
        <p className="lead">One craft. Uncharted terrain.<br />Find your line across a new world.</p>
      </div>
      <div className="login-orbit" aria-hidden="true" />
    </section>
    <main className="login-entry">
      <form key="pilot-entry" className="entry-form panel" autoComplete="off" onSubmit={e => { e.preventDefault(); if (callsign.trim()) { setUser(PersistenceService.login(callsign.trim())); setScreen('mission'); } }}>
        <h2>Your callsign</h2>
        <p className="muted">Choose a pilot name to start or resume.</p>
        <label htmlFor="callsign">Callsign</label>
        <input id="callsign" name="pilot-callsign" type="text" autoComplete="off" spellCheck={false} maxLength={24} required value={callsign} onChange={e => setCallsign(e.target.value)} placeholder="Your pilot name" />
        <Button variant="primary" type="submit" disabled={!callsign.trim()}>Continue <span aria-hidden="true">↗</span>
        </Button>
        <p className="fineprint">No account needed. Progress is saved in this browser.</p>
      </form>
    </main>
  </div>;

  const level = user.upgrades.fuelEfficiency;
  const cost = CONFIG.upgrades.costs[level + 1];
  const saving = (n: number) => Math.round(n * CONFIG.fuel.upgradeEfficiency * 100);
  const activeLivery = LIVERIES.find(p => p.skin === user.upgrades.skin && p.accentColor === user.upgrades.accentColor)?.name ?? 'Custom';
  return <>
    {screen === 'playing' ? <main className="flight" data-boosting={stats.boosting && !stats.isCrashing} data-crashing={stats.isCrashing}>
      <div className="flight-canvas" ref={container} />
      <div className="flight-vignette" />
      <FlightEffects stats={stats} level={effects} />
      <div ref={reticle} className="flight-reticle" aria-hidden="true">
        <i />
        <b />
      </div>
      {!ready && <div className="flight-loading" role="status"><span className="loading-orbit" aria-hidden="true" />Preparing terrain…</div>}
      <FlightWarning warning={stats.warning} motion={effects !== 'off'} />
      <FlightHUD stats={stats} fuelEnabled={CONFIG.fuel.enabled} track={radioTrack} musicEnabled={musicEnabled} onToggleMusic={() => setMusicEnabled(value => !value)} />
      {paused && <Modal title="Flight paused" onClose={() => pause(false)}>
        <p className="muted">{world.name} · {region} · {world.conditions.timeOfDay}</p>
        <p className="fineprint">{(stats.dist / 1000).toFixed(2)} km flown · {number(stats.points)} credits earned · {world.code}</p>
        <p className="fineprint">Altitude {number(stats.alt)} m · Ground clearance {number(Math.max(0, stats.clearance))} m</p>
        <Controls />
        <FlightRadio track={radioTrack} enabled={musicEnabled} onToggle={() => setMusicEnabled(value => !value)} className="flight-radio--paused" />
        <EffectsControl value={effects} onChange={setEffects} />
        <div className="dialog-actions">
          <Button variant="primary" onClick={() => pause(false)}>Resume flight</Button>
          <Button onClick={() => finish.current('Flight ended by pilot')}>End flight & bank credits</Button>
        </div>
      </Modal>}
    </main> : <div className={'app-shell app-shell--workspace'}>
      <header className="app-header">
        <Brand />
        <nav aria-label="Primary">
          <Button variant="quiet" aria-current={screen === 'mission' ? 'page' : undefined} onClick={() => { setScreen('mission'); setNotice(''); }}><Compass aria-hidden="true" />Mission</Button>
          <Button variant="quiet" aria-current={screen === 'hangar' ? 'page' : undefined} onClick={() => { setScreen('hangar'); setNotice(''); }}><Plane aria-hidden="true" />Hangar</Button>
        </nav>
        <div className="pilot">
          <span><span className="pilot-name"><User size={14} strokeWidth={1.6} aria-hidden="true" />{user.username}</span><small>{number(user.totalPoints)} credits</small>
          </span>
          <Button variant="quiet" onClick={logout}>Switch pilot</Button>
        </div>
      </header>
      <main key={screen} className="workspace">
        <div className="page-heading">
          <div>
            <h1 ref={heading} tabIndex={-1}>{screen === 'hangar' ? 'Aircraft' : screen === 'result' ? 'Flight report' : 'Destination'}</h1>
          </div>
          <Button variant="quiet" onClick={() => setManual(true)}><BookOpen aria-hidden="true" />Flight manual</Button>
        </div>
        {error && <p className="message message--error" role="alert">{error}</p>}<div className="sr-only" role="status">{notice}</div>
        {screen === 'mission' && <div className="mission-grid">
          <section className="panel destination">
            <WorldArt world={world} />
            <div className="panel-body">
              <div className="section-heading">
                <div>
                  <h2>{world.name}</h2>
                </div>
                <span className="tag">{world.kind}</span>
              </div>
              <div className="destination-specs">
                <Metric label="Conditions" value={world.conditions.timeOfDay + ' / ' + world.conditions.weather} />
                <Metric label="Surface regions" value={world.terrain.regions.join(' / ')} />
              </div>
            </div>
          </section>
          <aside className="mission-aside">
            <section className="panel panel-body">
              <h3>Revisit a world</h3>
              <p className="muted">Keep this code to return.</p>
              <form key="destination-code" autoComplete="off" onSubmit={applyCode}>
                <label htmlFor="world-code">World code
                </label>
                <div className="inline-field">
                  <input id="world-code" name="destination-code" value={code} maxLength={8} spellCheck={false} autoComplete="off" aria-invalid={!!codeError} aria-describedby={codeError ? 'code-error' : undefined} onChange={e => setCode(e.target.value.toUpperCase())} />
                  <Button type="submit">Load</Button>
                </div>
                {codeError && <p id="code-error" className="field-error" role="alert">{codeError}</p>}
              </form>
            </section>
            <section className="panel panel-body action-panel">
              <Button variant="primary" className="full-width" onClick={launch}>Launch flight <ArrowUpRight aria-hidden="true" /></Button>
              <Button className="full-width" onClick={nextWorld}><Shuffle aria-hidden="true" />New destination</Button>
            </section>
          </aside>
        </div>}
        {screen === 'hangar' && <div className="hangar-grid">
          <section className="panel aircraft-panel">
            <PreviewBoundary>
              <ShipPreview skinColor={user.upgrades.skin} accentColor={user.upgrades.accentColor} world={world} height={350} />
            </PreviewBoundary>
            <div className="panel-body">
              <div className="section-heading">
                <h2>Scout / 01</h2>
              </div>
              <p className="muted">Low-altitude survey craft · {activeLivery} finish</p>
            </div>
          </section>
          <aside className="mission-aside">
            <section className="panel panel-body">
              <div className="section-heading">
                <p className="eyebrow">Propulsion module</p>
                <span className="tag">{level} / 5</span>
              </div>
              <h2>Drive efficiency</h2>
              <p className="muted">Lower plasma draw. Flight handling unchanged.</p>
              <div className="upgrade-levels" aria-label={'Level ' + level + ' of 5'}>{[1, 2, 3, 4, 5].map(n => <span key={n} className={n <= level ? 'filled' : ''} />)}</div>
              <div className="upgrade-comparison">
                <Metric label="Current reduction" value={saving(level)} unit="%" />{level < 5 && <Metric label="Next reduction" value={saving(level + 1)} unit="%" />}</div>
              <Button variant="primary" className="full-width" disabled={level === 5 || !CONFIG.fuel.enabled || user.totalPoints < cost} onClick={() => { if (level >= 5 || user.totalPoints < cost) return; save({ ...user, totalPoints: user.totalPoints - cost, upgrades: { ...user.upgrades, fuelEfficiency: level + 1 } }); setNotice('Drive efficiency upgraded to level ' + (level + 1) + '.'); }}>{level === 5 ? 'Fully upgraded' : 'Upgrade · ' + number(cost) + ' cr'}</Button>
              <p className="fineprint">{!CONFIG.fuel.enabled ? 'Plasma is disabled for this build.' : level === 5 ? 'Maximum drive efficiency installed.' : user.totalPoints < cost ? number(cost - user.totalPoints) + ' more credits required.' : 'Balance after upgrade: ' + number(user.totalPoints - cost) + ' credits.'}</p>
            </section>
            <section className="panel panel-body finish-panel">
              <h3 id="hull-finish-label">Hull finish</h3>
              <div className="liveries" role="group" aria-labelledby="hull-finish-label">{LIVERIES.map(p => <button key={p.name} className="livery" aria-pressed={activeLivery === p.name} onClick={() => { save({ ...user, upgrades: { ...user.upgrades, skin: p.skin, accentColor: p.accentColor } }); setNotice(p.name + ' finish applied.'); }}>
                <span className="livery-colors" aria-hidden="true"><span className="swatch swatch--primary" title="Primary hull" style={{ background: p.skin }} /><span className="swatch swatch--secondary" title="Secondary trim" style={{ background: p.accentColor }} /></span><span>{p.name}</span></button>)}</div>
            </section>
          </aside>
        </div>}
        {screen === 'result' && <section className="panel report">
          <div className="report-visual">
            <WorldArt world={world} />
            <div className="panel-body">
              <h2>{world.name}</h2>
              <p className="mono muted">{world.code}</p>
            </div>
          </div>
          <div className="report-content">
            <div className="report-kicker"><FileText size={15} aria-hidden="true" /><span>Flight debrief</span></div>
            <h2>{reason === 'Flight ended by pilot' ? 'Flight ended' : reason.toLowerCase().replace(/^./, s => s.toUpperCase())}</h2>
            <div className="report-metrics">
              <div className="report-stat"><Route aria-hidden="true" /><Metric label="Distance covered" value={(record.distance / 1000).toFixed(2)} unit="km" /></div>
              <div className="report-stat report-stat--reward"><Coins aria-hidden="true" /><Metric label="Credits banked" value={'+' + number(earned)} /></div>
              <div className="report-stat"><Gauge aria-hidden="true" /><Metric label="Peak airspeed" value={number(record.peakSpeed)} unit="km/h" /></div>
              <div className="report-stat"><Mountain aria-hidden="true" /><Metric label="Highest altitude" value={number(record.highestAltitude)} unit="m" /></div>
              <div className="report-stat"><Timer aria-hidden="true" /><Metric label="Flight time" value={`${Math.floor(record.seconds / 60)}:${String(Math.floor(record.seconds % 60)).padStart(2, '0')}`} /></div>
              {CONFIG.fuel.enabled && <div className="report-stat"><Zap aria-hidden="true" /><Metric label="Plasma pickups" value={number(record.recharges)} /></div>}
            </div>
            <div className="dialog-actions">
              <Button variant="primary" onClick={launch}><RotateCcw aria-hidden="true" />Fly this world again</Button>
              <Button onClick={() => { nextWorld(); setScreen('mission'); }}><Compass aria-hidden="true" />Explore a new world</Button>
            </div>
          </div>
        </section>}
      </main>
    </div>}
    {manual && <Modal title="Flight manual" onClose={() => setManual(false)}>
      <p className="muted">The aircraft advances automatically. Bank to turn and use pitch to follow the terrain.</p>
      <Controls />
      <EffectsControl value={effects} onChange={setEffects} />
      <p className="fineprint">Maintain ground clearance and stay below {CONFIG.altitude.warningThreshold} m altitude. Above {CONFIG.altitude.criticalThreshold} m, you have {CONFIG.altitude.criticalTimeout} seconds to descend. Terrain contact ends the flight.{CONFIG.fuel.enabled && ' Fly through plasma tower beams to replenish fuel and earn credits. Low, centered passes collect more plasma.'} The flight marker shows your heading; weapons are not installed.</p>
      <Button variant="primary" onClick={() => setManual(false)}>Understood</Button>
    </Modal>}
  </>;
}
