import React, { useEffect, useRef, useState } from 'react';
import { atmosphereBackground } from './atmosphereBackground';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { ShipModel } from '../engine/ShipModel';
import { previewFlightMotion } from './PreviewFlightMotion';
import { LightingManager } from '../engine/LightingManager';
import { WorldProfile } from '../engine/WorldProfile';
import { CONFIG } from '../engine/constants';

interface ShipPreviewProps { skinColor: string; accentColor: string; world: WorldProfile; width?: number; height?: number; minimal?: boolean; }

/** Fixed-camera flight study using the same aircraft as the flight controller. */
export const ShipPreview: React.FC<ShipPreviewProps> = ({ skinColor, accentColor, world, minimal = false }) => {
  const host = useRef<HTMLDivElement>(null);
  const pausedRef = useRef(false);
  const syncRef = useRef<(() => void) | null>(null);
  const resetRef = useRef<(() => void) | null>(null);
  const [paused, setPaused] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const element = host.current!;
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(media.matches); setFailed(false);
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); }
    catch { setFailed(true); return; }
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    element.appendChild(renderer.domElement);
    renderer.domElement.setAttribute('aria-hidden', 'true');
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(35, 1, .1, 200);
    const controls = minimal ? null : new OrbitControls(camera, element);
    if (controls) {
      controls.enablePan = false; controls.enableZoom = false; controls.enableDamping = false;
      controls.minPolarAngle = .25; controls.maxPolarAngle = Math.PI - .25;
    }
    const ship = new ShipModel(skinColor, accentColor);
    scene.add(ship.group);
    const lighting = new LightingManager(scene, world, renderer);
    // Soft inspection fill keeps dark-world finishes legible against the hangar backdrop.
    scene.add(new THREE.HemisphereLight(0xdce8ef, 0x667482, .65));
    const inspectionFill = new THREE.DirectionalLight(0xf3eee4, .8);
    inspectionFill.position.set(10, 6, 8);
    scene.add(inspectionFill);
    const sweep = new THREE.DirectionalLight(0xd4e8ff, .15);
    sweep.position.set(8, 3, 5); scene.add(sweep);
    const defaultView = minimal ? new THREE.Vector3(7.5, 11.5, 6.5) : new THREE.Vector3(10, 5, 6);
    const view = defaultView.clone().normalize();
    const dustGeometry = new THREE.BufferGeometry();
    const dust = new Float32Array(90 * 3);
    for (let i = 0; i < 90; i++) {
      dust[i * 3] = Math.sin(i * 83.13) * 22;
      dust[i * 3 + 1] = Math.cos(i * 19.73) * 9;
      dust[i * 3 + 2] = Math.sin(i * 47.17) * 24;
    }
    dustGeometry.setAttribute('position', new THREE.BufferAttribute(dust, 3));
    const dustMaterial = new THREE.PointsMaterial({ color: 0x8ca4b2, size: .035, transparent: true, opacity: .25, depthWrite: false });
    scene.add(new THREE.Points(dustGeometry, dustMaterial));
    // Fit shared exhaust at maximum thrust before restoring the cruise pose.
    ship.setThrusterGlow(CONFIG.shipGlow.thrustTarget, CONFIG.shipGlow.thrustTarget);
    ship.group.updateMatrixWorld(true);
    const vertices: THREE.Vector3[] = [];
    ship.group.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      const positions = object.geometry.attributes.position;
      for (let i = 0; i < positions.count; i++) vertices.push(new THREE.Vector3().fromBufferAttribute(positions, i).applyMatrix4(object.matrixWorld));
    });
    const fitPoints: THREE.Vector3[] = [];
    // Fit actual geometry rather than the empty corners of a wide-wing bounding box.
    for (const pitch of [-2, 0, 2]) for (const bank of [-8, 0, 8]) {
      const rotation = new THREE.Euler(THREE.MathUtils.degToRad(pitch), 0, THREE.MathUtils.degToRad(bank));
      vertices.forEach(vertex => fitPoints.push(vertex.clone().applyEuler(rotation)));
    }
    const cameraRight = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), view).normalize();
    const cameraUp = new THREE.Vector3().crossVectors(view, cameraRight).normalize();
    let frame = 0, previous = 0, time = 0, visible = true, disposed = false, lost = false;
    const moving = () => !pausedRef.current && !media.matches && visible && !document.hidden && !disposed && !lost;
    const pose = (dt: number) => {
      const { roll, pitch, y, z, boost } = previewFlightMotion(time);
      const yaw = minimal ? Math.sin(time * .41) * (3.5 * Math.PI / 180) : 0;
      ship.group.rotation.set(pitch, yaw, roll);
      ship.group.position.set(0, y, z);
      ship.setControlSurfaces(pitch / .15, roll / .3, dt * 60, false, yaw / .12);
      const glow = THREE.MathUtils.lerp(CONFIG.shipGlow.idleBase, CONFIG.shipGlow.thrustTarget, boost);
      ship.setThrusterGlow(glow, glow, boost > .15);
      sweep.position.set(Math.sin(time * .28) * 9, 4, Math.cos(time * .28) * 9);
      sweep.intensity = .1 + (Math.sin(time * .28) * .5 + .5) * .2;
      dustMaterial.opacity = .2 + boost * .3;
      element.style.setProperty('--flight-drift', `${Math.sin(time * .13) * 8}%`);
    };
    const draw = (now: number) => {
      frame = 0;
      if (disposed || lost || !visible || document.hidden) return;
      if (!previous || now - previous >= 1000 / 30) {
        const dt = previous ? Math.min((now - previous) / 1000, .1) : 0;
        previous = now;
        if (moving()) {
          time += dt;
          const speed = previewFlightMotion(time).speed;
          for (let i = 2; i < dust.length; i += 3) { dust[i] -= dt * speed; if (dust[i] < -24) dust[i] += 48; }
          dustGeometry.attributes.position.needsUpdate = true;
          pose(dt);
        }
        renderer.render(scene, camera);
      }
      if (moving()) frame = requestAnimationFrame(draw);
    };
    const sync = () => { cancelAnimationFrame(frame); previous = 0; draw(performance.now()); };
    syncRef.current = sync;
    const fit = () => {
      const w = Math.max(1, element.clientWidth), h = Math.max(1, element.clientHeight);
      if (camera.position.lengthSq() > 0) view.copy(camera.position).normalize();
      cameraRight.crossVectors(new THREE.Vector3(0, 1, 0), view).normalize();
      cameraUp.crossVectors(view, cameraRight).normalize();
      camera.aspect = w / h;
      const halfFov = THREE.MathUtils.degToRad(camera.fov / 2);
      const vertical = Math.tan(halfFov), horizontal = vertical * camera.aspect;
      let distance = 0;
      for (const p of fitPoints) distance = Math.max(distance, p.dot(view) + 1.1 + Math.max((Math.abs(p.dot(cameraRight)) + 1) * 1.18 / horizontal, (Math.abs(p.dot(cameraUp)) + .6) * 1.3 / vertical));
      if (minimal) distance *= 0.68;
      camera.position.copy(view).multiplyScalar(distance);
      camera.lookAt(0, 0, 0); camera.updateProjectionMatrix();
      renderer.setSize(w, h, false); sync();
    };
    camera.position.copy(view);
    const change = () => fit();
    controls?.addEventListener('change', change);
    resetRef.current = controls ? () => { camera.position.copy(defaultView); fit(); controls.update(); } : null;
    const key = (event: KeyboardEvent) => {
      if (!controls || !['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home'].includes(event.key)) return;
      event.preventDefault();
      if (event.key === 'Home') { resetRef.current?.(); return; }
      const spherical = new THREE.Spherical().setFromVector3(camera.position);
      spherical.theta += event.key === 'ArrowLeft' ? -.12 : event.key === 'ArrowRight' ? .12 : 0;
      spherical.phi = THREE.MathUtils.clamp(spherical.phi + (event.key === 'ArrowUp' ? -.1 : event.key === 'ArrowDown' ? .1 : 0), .25, Math.PI - .25);
      camera.position.setFromSpherical(spherical); fit(); controls.update();
    };
    if (controls) element.addEventListener('keydown', key);
    const resize = new ResizeObserver(fit);
    resize.observe(element);
    const observer = new IntersectionObserver(entries => { visible = entries[0].isIntersecting; sync(); });
    observer.observe(element);
    const motionChange = () => { setReduced(media.matches); sync(); };
    media.addEventListener('change', motionChange);
    document.addEventListener('visibilitychange', sync);
    const contextLost = (event: Event) => { event.preventDefault(); lost = true; cancelAnimationFrame(frame); setFailed(true); };
    renderer.domElement.addEventListener('webglcontextlost', contextLost);
    pose(0);
    return () => {
      disposed = true; cancelAnimationFrame(frame); syncRef.current = null;
      resetRef.current = null;
      if (controls) { controls.removeEventListener('change', change); controls.dispose(); element.removeEventListener('keydown', key); }
      resize.disconnect(); observer.disconnect(); media.removeEventListener('change', motionChange);
      document.removeEventListener('visibilitychange', sync);
      renderer.domElement.removeEventListener('webglcontextlost', contextLost);
      ship.dispose(); lighting.dispose(); dustGeometry.dispose(); dustMaterial.dispose();
      renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove();
    };
  }, [skinColor, accentColor, world, minimal]);

  return <div id="ship-preview-wrapper" className={minimal ? 'ship-preview--hero' : undefined}>
    <div
      id="ship-preview-canvas"
      ref={host}
      tabIndex={minimal ? -1 : 0}
      style={{ background: minimal ? 'transparent' : atmosphereBackground(world) }}
      role={minimal ? undefined : 'group'}
      aria-hidden={minimal || undefined}
      aria-label={minimal ? undefined : 'Scout preview. Drag or use arrow keys to rotate; Home resets the view.'}
    />
    {!minimal && !failed && <button className="preview-reset" type="button" onClick={() => resetRef.current?.()}>Reset view</button>}
    {failed ? <div className="ship-preview-static" role="img" aria-label="Static scout silhouette">
      <svg viewBox="0 0 240 100" aria-hidden="true"><path fill={skinColor} d="m120 8 10 39 96 12-1 10-95-5-2 24h-16l-2-24-95 5-1-10 96-12Z"/><path fill={accentColor} d="M45 57h36v4H45zm114 0h36v4h-36z"/></svg>
      <span>Static preview · Flight study unavailable</span>
    </div> : !minimal && <button type="button" className="preview-motion" disabled={reduced} aria-pressed={paused || reduced} onClick={() => {
      pausedRef.current = !paused; setPaused(!paused); syncRef.current?.();
    }}>{reduced ? 'Reduced motion' : paused ? 'Resume motion' : 'Pause motion'}</button>}
  </div>;
};
