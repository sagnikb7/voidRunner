import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Compass, Plane, BookOpen, ArrowUpRight, Shuffle, RotateCcw } from 'lucide-react';
import { FlightRecord, TelemetrySample } from './engine/FlightRecord';
import { FlightReportCharts, getOutcomeMeta } from './components/FlightReportCharts';
import { FlightHUD, FlightRadio, FlightWarning } from './components/FlightHUD';
import { FlightSandbox } from './components/FlightSandbox';
import { FlightEffects, EffectsControl, EffectsLevel, InvertPitchControl, effectsGain } from './components/FlightEffects';
import { GameEngine, GameStats } from './engine/GameEngine';
import { PersistenceService, UserData, generatePilotCrest } from './engine/PersistenceService';
import { PilotCrest } from './components/PilotCrest';
import { ShipPreview } from './components/ShipPreview';
import { HeroPlanet } from './components/WorldPreview';
import { Brand, Button, Controls, Metric, Modal, PreviewBoundary, WorldArt } from './components/Interface';
import { MusicManager, RADIO_TRACKS } from './engine/MusicManager';
import type { RadioTrack } from './engine/MusicManager';
import { CONFIG } from './engine/constants';
import { createWorld, discoverWorld, parseWorldCode } from './engine/WorldProfile';
import { useFullscreen } from './components/useFullscreen';

const LIVERIES = [
  { name: 'Ceramic',   skin: '#dce4ec', accentColor: '#e07a3d' },
  { name: 'Alabaster', skin: '#ede0d8', accentColor: '#c84238' },
  { name: 'Glacier',   skin: '#cde2f2', accentColor: '#2c7cc4' },
  { name: 'Titanium',  skin: '#dcd9cc', accentColor: '#d9a12b' },
  { name: 'Nimbus',    skin: '#cfe4df', accentColor: '#24947f' },
  { name: 'Quartz',    skin: '#d5d9e8', accentColor: '#3a5683' },
];
const INITIAL: GameStats = { health: 100, maxHealth: 100, fuel: 100, maxFuel: 100, points: 0, speed: 0, alt: 0, dist: 0, warning: '', isCrashing: false, statusMessage: '', clearance: 0, boosting: false, nos: { charge: 1, active: false, overheated: false, cooldownSeconds: 0 }, heading: 0, entryProgress: 0, tower: null };
type Screen = 'mission' | 'hangar' | 'playing' | 'result' | 'onboarding' | 'sandbox';
const number = (n: number) => Math.floor(n).toLocaleString();

export default function App() {
  const [user, setUser] = useState<UserData | null>(() => PersistenceService.getCurrentUser());
  const [callsign, setCallsign] = useState('');
  const [callsignError, setCallsignError] = useState('');
  const [screen, setScreen] = useState<Screen>('mission');
  const [world, setWorld] = useState(() => createWorld(CONFIG.terrain.seed ?? undefined));
  const [code, setCode] = useState(world.code);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [codeError, setCodeError] = useState('');
  const [manual, setManual] = useState(false);
  const [paused, setPaused] = useState(false);
  const { active: fullscreenActive, supported: fullscreenSupported, toggle: toggleFullscreen } = useFullscreen();
  const [ready, setReady] = useState(false);
  const [effects, setEffects] = useState<EffectsLevel>('standard');
  const effectsRef = useRef(effects);
  effectsRef.current = effects;
  useEffect(() => { engine.current?.setEffectsIntensity(effectsGain(effects)); }, [effects]);
  const [invertWSPitch, setInvertWSPitch] = useState<boolean>(() => PersistenceService.getInvertWSPitch());
  const invertWSPitchRef = useRef(invertWSPitch);
  invertWSPitchRef.current = invertWSPitch;
  useEffect(() => {
    PersistenceService.setInvertWSPitch(invertWSPitch);
    engine.current?.setInvertWSPitch(invertWSPitch);
  }, [invertWSPitch]);
  const [stats, setStats] = useState(INITIAL);
  const [musicEnabled, setMusicEnabled] = useState(true);
  const musicEnabledRef = useRef(musicEnabled);
  musicEnabledRef.current = musicEnabled;
  const [radioTrack, setRadioTrack] = useState<RadioTrack | null>(null);
  const [region, setRegion] = useState('Departure zone');
  const [reason, setReason] = useState('');
  const [earned, setEarned] = useState(0);
  const [record, setRecord] = useState(() => new FlightRecord().snapshot());
  const [telemetry, setTelemetry] = useState<TelemetrySample[]>([]);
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
      if (e.key === 'Escape' && !e.repeat && !pauseRef.current) {
        // While fullscreen, the browser consumes Escape to leave fullscreen; never pause on that press.
        if (document.fullscreenElement) return;
        e.preventDefault(); pause(true);
      } else if ((e.key === 'f' || e.key === 'F') && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !pauseRef.current) {
        toggleFullscreen();
      }
    };
    const blur = () => pause(true);
    window.addEventListener('keydown', key); window.addEventListener('blur', blur);
    return () => { window.removeEventListener('keydown', key); window.removeEventListener('blur', blur); };
  }, [screen, pause, toggleFullscreen]);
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
      game = new GameEngine(flightContainer, user.upgrades, world, { invertWSPitch: invertWSPitchRef.current });
      engine.current = game;
      game.setEffectsIntensity(effectsGain(effectsRef.current));
      game.onEntryComplete = () => {
        if (disposed) return;
        // Slow 3.2s crossfade-in once cloud-break finishes and pilot takes control.
        music.start(musicEnabledRef.current, 3200);
      };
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
        setTelemetry(game.flightRecord.telemetry());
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
    <HeroPlanet />
    <section className="login-story">
      <Brand />
      <div className="login-ship" aria-hidden="true">
        <PreviewBoundary>
          <ShipPreview skinColor={LIVERIES[0].skin} accentColor={LIVERIES[0].accentColor} world={world} minimal />
        </PreviewBoundary>
      </div>
      <div>
        <h1>Beyond<br />known airspace.</h1>
        <p className="lead">One craft. Uncharted terrain.<br />Find your line across a new world.</p>
      </div>
    </section>
    <main className="login-entry">
      <form
        key="pilot-entry"
        className="entry-form panel"
        autoComplete="off"
        onSubmit={e => {
          e.preventDefault();
          const cleaned = callsign.trim();
          if (!/^[A-Za-z0-9]{1,20}$/.test(cleaned)) {
            setCallsignError('Letters and numbers only — no spaces.');
            return;
          }
          const isNew = !PersistenceService.exists(cleaned);
          const profile = PersistenceService.login(cleaned);
          setUser(profile);
          setCallsignError('');
          setScreen(isNew ? 'onboarding' : 'mission');
        }}
      >
        <h2>Your callsign</h2>
        <p className="muted">Choose a pilot name to start or resume.</p>
        <input
          id="callsign"
          name="pilot-callsign"
          aria-label="Callsign"
          type="text"
          autoComplete="off"
          spellCheck={false}
          maxLength={20}
          pattern="[A-Za-z0-9]+"
          required
          value={callsign}
          aria-invalid={!!callsignError}
          onChange={e => {
            const next = e.target.value.replace(/[^A-Za-z0-9]/g, '');
            setCallsign(next);
            if (callsignError) setCallsignError('');
          }}
          placeholder="Callsign (letters & numbers)"
        />
        {callsignError && <p className="field-error" role="alert">{callsignError}</p>}
        <Button variant="primary" type="submit" disabled={!/^[A-Za-z0-9]+$/.test(callsign)}>Continue <span aria-hidden="true">↗</span>
        </Button>
      </form>
    </main>
  </div>;

  const level = user.upgrades.fuelEfficiency;
  const maxLevel = CONFIG.upgrades.costs.length - 1;
  const cost = CONFIG.upgrades.costs[level + 1];
  const efficiency = (n: number) => CONFIG.upgrades.efficiencyByLevel[Math.max(0, Math.min(maxLevel, n))] ?? 0;
  const saving = (n: number) => Math.round(efficiency(n) * 100);
  const endurance = (n: number) => {
    const rate = CONFIG.fuel.drainRate * 60 * (1 - efficiency(n));
    const cruiseSec = Math.round(CONFIG.fuel.max / rate);
    const nosSec = (CONFIG.fuel.max / (rate * CONFIG.fuel.boostDrainMultiplier)).toFixed(1);
    return `${cruiseSec} s cruise · ${nosSec} s NOS`;
  };
  const activeLivery = LIVERIES.find(p => p.skin === user.upgrades.skin && p.accentColor === user.upgrades.accentColor)?.name ?? 'Custom';
  const activeCrest = user.crest ?? generatePilotCrest(user.username);
  return <>
    {screen === 'onboarding' ? <main className="onboarding">
      <div className="onboarding-card">
        <div className="onboarding-crest">
          <span className="onboarding-ring" aria-hidden="true" />
          <PilotCrest crest={activeCrest} size={96} className="pilot-crest--hero" />
        </div>
        <span className="onboarding-kicker">Scout / 01 · Commissioned</span>
        <h1>{user.username}</h1>
        <p className="onboarding-brief">
          Welcome to VoidRunner Flight Division. Run low-altitude recon across uncharted worlds,
          weave between plasma towers to hold your reserve, and bank credits to tune drive efficiency.
        </p>
        <div className="onboarding-actions">
          <Button variant="primary" onClick={() => setScreen('sandbox')}>Flight orientation <span aria-hidden="true">↗</span></Button>
          <Button variant="quiet" onClick={() => setScreen('mission')}>Skip to flight deck</Button>
        </div>
      </div>
    </main> : screen === 'sandbox' ? <FlightSandbox upgrades={user.upgrades} invertWSPitch={invertWSPitch} onExit={() => setScreen('mission')} /> : screen === 'playing' ? <main className="flight" data-boosting={stats.boosting && !stats.isCrashing} data-crashing={stats.isCrashing}>
      <div className="flight-canvas" ref={container} />
      <div className="flight-vignette" />
      <FlightEffects stats={stats} level={effects} />
      <div ref={reticle} className="flight-reticle" data-booted={stats.entryProgress >= 0.78} aria-hidden="true">
        <i />
        <b />
      </div>
      {!ready && <div className="flight-loading" role="status"><span className="loading-orbit" aria-hidden="true" />Preparing terrain…</div>}
      <FlightWarning warning={stats.warning} stats={stats} motion={effects !== 'off'} />
      <FlightHUD stats={stats} fuelEnabled={CONFIG.fuel.enabled} track={radioTrack} musicEnabled={musicEnabled} onToggleMusic={() => setMusicEnabled(value => !value)} fullscreenActive={fullscreenActive} fullscreenSupported={fullscreenSupported} />
      {paused && <Modal title="Flight paused" onClose={() => pause(false)}>
        <div className="pause-layout">
          <div className="pause-summary">
            <div className="pause-world">
              <span className="pause-world__name">{world.name}</span>
              <span className="pause-world__meta muted">{region} · {world.conditions.timeOfDay} · <span className="mono">{world.code}</span></span>
            </div>
            <div className="pause-telemetry" aria-label="Current flight telemetry">
              <Metric label="Distance" value={(stats.dist / 1000).toFixed(2)} unit="km" />
              <Metric label="Credits" value={number(stats.points)} unit="cr" />
              <Metric label="Altitude" value={number(stats.alt)} unit="m" />
              <Metric label="Clearance" value={number(Math.max(0, stats.clearance))} unit="m" />
            </div>
          </div>
          <div className="pause-grid">
            <section className="pause-section pause-section--controls" aria-labelledby="paused-controls-heading">
              <h3 id="paused-controls-heading" className="label pause-section__heading">Flight controls</h3>
              <Controls invertWSPitch={invertWSPitch} />
            </section>
            <div className="pause-section pause-section--systems">
              <section className="settings-group" aria-labelledby="paused-settings-heading">
                <h3 id="paused-settings-heading" className="label settings-group__heading">Settings</h3>
                <EffectsControl value={effects} onChange={setEffects} />
                <InvertPitchControl value={invertWSPitch} onChange={setInvertWSPitch} />
              </section>
              <div className="pause-radio">
                <FlightRadio track={radioTrack} enabled={musicEnabled} onToggle={() => setMusicEnabled(value => !value)} className="flight-radio--paused" />
              </div>
            </div>
          </div>
          <div className="dialog-actions pause-actions">
            <span className="pause-hint" aria-hidden="true"><kbd>Esc</kbd> to resume</span>
            <div className="pause-actions__buttons">
              <Button variant="primary" onClick={() => pause(false)}>Resume flight</Button>
              <Button onClick={() => finish.current('Flight ended by pilot')}>End flight & bank credits</Button>
            </div>
          </div>
        </div>
      </Modal>}
    </main> : <div className={'app-shell app-shell--workspace'}>
      <header className="app-header">
        <Brand />
        <nav aria-label="Primary">
          <Button variant="quiet" aria-current={screen === 'mission' ? 'page' : undefined} onClick={() => { setScreen('mission'); setNotice(''); }}><Compass aria-hidden="true" />Mission</Button>
          <Button
            variant="quiet"
            className={user.hangarVisited === false && screen !== 'hangar' ? 'nav-discover' : undefined}
            aria-current={screen === 'hangar' ? 'page' : undefined}
            onClick={() => {
              if (user.hangarVisited === false) save({ ...user, hangarVisited: true });
              setScreen('hangar');
              setNotice('');
            }}
          >
            <Plane aria-hidden="true" />Hangar
            {user.hangarVisited === false && screen !== 'hangar' && <span className="nav-discover__dot" aria-hidden="true" />}
          </Button>
        </nav>
        <div className="pilot">
          <PilotCrest crest={activeCrest} size={34} />
          <span><span className="pilot-name">{user.username}</span><small>{number(user.totalPoints)} credits</small>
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
          <section className="panel destination" aria-labelledby="destination-name">
            <WorldArt world={world} showConditions={false} />
            <div className="panel-body">
              <header className="destination-heading">
                <p className="label">{world.classification}</p>
                <h2 id="destination-name">{world.name}</h2>
              </header>
              <dl className="destination-specs">
                <div>
                  <dt className="label">Flight conditions</dt>
                  <dd>{world.conditions.timeOfDay} <span aria-hidden="true">·</span> {world.conditions.weather}</dd>
                </div>
                <div>
                  <dt className="label">Surface regions</dt>
                  <dd>
                    <ul role="list" className="destination-regions">
                      {world.terrain.regions.map(regionName => <li key={regionName}>{regionName}</li>)}
                    </ul>
                  </dd>
                </div>
              </dl>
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
              <div className="upgrade-levels" aria-label={'Level ' + level + ' of ' + maxLevel}>{[1, 2, 3, 4, 5].map(n => <span key={n} className={n <= level ? 'filled' : ''} />)}</div>
              <div className="upgrade-comparison">
                <div className="upgrade-tier">
                  <Metric label="Current reduction" value={saving(level)} unit="%" />
                  <span className="upgrade-endurance">{endurance(level)}</span>
                </div>
                {level < maxLevel && <div className="upgrade-tier">
                  <Metric label="Next tier" value={saving(level + 1)} unit="%" />
                  <span className="upgrade-endurance">{endurance(level + 1)}</span>
                </div>}
              </div>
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
        {screen === 'result' && (() => {
          const outcome = getOutcomeMeta(reason);
          const avgSpeed = telemetry.length > 0
            ? Math.round(telemetry.reduce((sum, sample) => sum + sample.speed, 0) / telemetry.length)
            : Math.round(record.peakSpeed);
          const duration = `${Math.floor(record.seconds / 60)}:${String(Math.floor(record.seconds % 60)).padStart(2, '0')}`;
          return <section className="panel report">
          <div className="report-visual">
            <WorldArt world={world} />
            <div className="panel-body">
              <h2>{world.name}</h2>
              <p className="mono muted">{world.code} · {world.conditions.timeOfDay}</p>
            </div>
          </div>
          <div className="report-content">
            <header className="report-outcome" data-tone={outcome.tone}>
              <span className="report-outcome__label">{outcome.label}</span>
              <h2>{outcome.title}</h2>
            </header>
            <div className="report-summary">
              <div className="report-hero"><Metric label="Distance flown" value={(record.distance / 1000).toFixed(2)} unit="km" /></div>
              <div className="report-hero report-hero--reward"><Metric label="Credits banked" value={'+' + number(earned)} /></div>
            </div>
            <FlightReportCharts
              samples={telemetry}
              peakSpeed={record.peakSpeed}
              highestAltitude={record.highestAltitude}
              durationSeconds={record.seconds}
            />
            <div className="report-meta">
              <Metric label="Flight time" value={duration} />
              <Metric label="Average speed" value={number(avgSpeed)} unit="km/h" />
              {CONFIG.fuel.enabled && <Metric label="Plasma pickups" value={number(record.recharges)} />}
              {telemetry.length === 0 && <>
                <Metric label="Peak airspeed" value={number(record.peakSpeed)} unit="km/h" />
                <Metric label="Highest altitude" value={number(record.highestAltitude)} unit="m" />
              </>}
            </div>
            <div className="report-actions">
              <Button variant="primary" onClick={launch}><RotateCcw aria-hidden="true" />Fly this world again</Button>
              <Button onClick={() => { nextWorld(); setScreen('mission'); }}><Compass aria-hidden="true" />Explore a new world</Button>
            </div>
          </div>
        </section>;
        })()}
      </main>
    </div>}
    {manual && <Modal title="Flight manual" onClose={() => setManual(false)}>
      <p className="muted">The aircraft advances automatically. Bank to turn and use pitch to follow the terrain.</p>
      <Controls invertWSPitch={invertWSPitch} />
      <section className="settings-group" aria-labelledby="manual-settings-heading">
        <h3 id="manual-settings-heading" className="label settings-group__heading">Settings</h3>
        <EffectsControl value={effects} onChange={setEffects} />
        <InvertPitchControl value={invertWSPitch} onChange={setInvertWSPitch} />
      </section>
      <p className="fineprint">Maintain ground clearance and stay below {CONFIG.altitude.warningThreshold} m altitude. Above {CONFIG.altitude.criticalThreshold} m, you have {CONFIG.altitude.criticalTimeout} seconds to descend. Terrain contact ends the flight.{CONFIG.fuel.enabled && ' Fly through plasma tower beams to replenish fuel and earn credits. Low, centered passes collect more plasma.'} The flight marker shows your heading; weapons are not installed.</p>
      <div className="dialog-actions">
        <Button variant="primary" onClick={() => setManual(false)}>Understood</Button>
        <Button onClick={() => { setManual(false); setScreen('sandbox'); }}>Flight orientation sandbox</Button>
      </div>
    </Modal>}
  </>;
}
