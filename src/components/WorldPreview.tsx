import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { WorldProfile } from '../engine/WorldProfile';
import { atmosphereBackground } from './atmosphereBackground';

const noise = `
float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1,311.7,74.7))) * 43758.5453); }
float noise3(vec3 p) {
  vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
    mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);
}`;
const vertex = `varying vec3 vPoint, vNormal, vWorld;
void main() { vPoint=position; vNormal=normalize(mat3(modelMatrix)*normal);
vec4 world=modelMatrix*vec4(position,1.0); vWorld=world.xyz; gl_Position=projectionMatrix*viewMatrix*world; }`;

/** Lightweight illustrative globe, not a spherical map of the infinite flight heightfield. */
export function WorldPreview({ world }: { world: WorldProfile }) {
  const host = useRef<HTMLDivElement>(null);
  const pausedRef = useRef(false);
  const syncRef = useRef<(() => void) | null>(null);
  const [paused, setPaused] = useState(false);
  const [failed, setFailed] = useState(false);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const element = host.current!;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(media.matches); setFailed(false);
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true }); }
    catch { setFailed(true); return; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    element.appendChild(renderer.domElement);
    renderer.domElement.setAttribute('aria-hidden', 'true');
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(35, 1, .1, 30);
    const globe = new THREE.Group();
    globe.rotation.set(.12, .4, -.18);
    scene.add(globe);
    const sun = new THREE.Vector3(...world.lighting.position).normalize();
    // Orbit the survey camera relative to the sun for a useful lit/shaded view.
    const viewAzimuth = Math.atan2(sun.x, sun.z) + Math.PI / 3;
    // Keep a legible survey fill on the night side; sun direction still matches the flight profile.
    const material = new THREE.ShaderMaterial({
      uniforms: {
        c0: { value: new THREE.Color(world.terrain.colors[0]) }, c1: { value: new THREE.Color(world.terrain.colors[1]) },
        c2: { value: new THREE.Color(world.terrain.colors[2]) }, sun: { value: sun },
        air: { value: new THREE.Color(world.sky.horizon) }, lightColor: { value: new THREE.Color(world.lighting.color) },
        direct: { value: world.lighting.intensity }, seed: { value: (world.seed % 65536) / 311 },
        scale: { value: world.terrain.frequency * 3.2 }, terrace: { value: world.kind === 'mineral' ? 1 : 0 },
      },
      vertexShader: vertex,
      fragmentShader: `${noise}
      varying vec3 vPoint,vNormal,vWorld;
      uniform vec3 c0,c1,c2,sun,air,lightColor; uniform float seed,scale,direct,terrace;
      void main() {
        vec3 p=normalize(vPoint)*scale + vec3(seed,seed*.37,seed*.13);
        float n=noise3(p)*.6 + noise3(p*2.1)*.27 + noise3(p*4.3)*.13;
        float band=floor(n*8.0)/8.0; n=mix(n,band,terrace*.45);
        vec3 surface=mix(c0,c1,smoothstep(.3,.6,n)); surface=mix(surface,c2,smoothstep(.55,.76,n));
        float grain=noise3(p*18.0); surface*=.94+.08*grain;
        float lit=max(dot(normalize(vNormal),sun),0.0);
        float limb=pow(1.0-max(dot(normalize(vNormal),normalize(cameraPosition-vWorld)),0.0),3.0);
        vec3 color=surface*(.34+lit*min(direct,1.8)*.55)*mix(vec3(1),lightColor,.35);
        color=mix(color,air,limb*.38);
        gl_FragColor=vec4(color,1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    });
    const body = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 40), material);
    globe.add(body);
    const cloudMaterial = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { offset: { value: new THREE.Vector3(...world.sky.cloudOffset) }, density: { value: world.conditions.weather === 'High cloud' ? .35 : .56 }, tint: { value: new THREE.Color(world.sky.horizon) }, sun: { value: sun } },
      vertexShader: vertex,
      fragmentShader: `${noise}
      varying vec3 vPoint,vNormal; uniform vec3 offset,tint,sun; uniform float density;
      void main() { float n=noise3(normalize(vPoint)*vec3(4,11,4)+offset);
        float alpha=smoothstep(density,density+.22,n)*.36;
        gl_FragColor=vec4(mix(tint,vec3(.9),.45)*(.55+max(dot(normalize(vNormal),sun),0.0)*.45),alpha);
        #include <colorspace_fragment>
      }`,
    });
    const clouds = new THREE.Mesh(new THREE.SphereGeometry(1.012, 48, 32), cloudMaterial);
    globe.add(clouds);
    const atmosphereMaterial = new THREE.ShaderMaterial({
      side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { tint: { value: new THREE.Color(world.sky.middle) } }, vertexShader: vertex,
      fragmentShader: `varying vec3 vNormal,vWorld; uniform vec3 tint;
      void main(){float rim=pow(1.0-abs(dot(normalize(vNormal),normalize(cameraPosition-vWorld))),3.0); gl_FragColor=vec4(tint,rim*.3);}`,
    });
    globe.add(new THREE.Mesh(new THREE.SphereGeometry(1.055, 48, 32), atmosphereMaterial));
    let frame = 0, last = 0, visible = true, disposed = false, lost = false;
    const moving = () => visible && !document.hidden && !media.matches && !pausedRef.current && !disposed && !lost;
    const draw = (now: number) => {
      frame = 0;
      if (disposed || lost || !visible || document.hidden) return;
      if (!last || now - last >= 1000 / 30) {
        const dt = last ? Math.min((now - last) / 1000, .1) : 0;
        if (moving()) { globe.rotation.y += dt * .12; clouds.rotation.y += dt * .025; }
        last = now;
        renderer.render(scene, camera);
      }
      if (moving()) frame = requestAnimationFrame(draw);
    };
    const sync = () => { cancelAnimationFrame(frame); last = 0; draw(performance.now()); };
    syncRef.current = sync;
    const resize = new ResizeObserver(() => {
      const w = Math.max(1, element.clientWidth), h = Math.max(1, element.clientHeight);
      camera.aspect = w / h;
      const halfFov = THREE.MathUtils.degToRad(camera.fov / 2);
      const angle = Math.min(halfFov, Math.atan(Math.tan(halfFov) * camera.aspect));
      const distance = 1.32 / Math.sin(angle);
      camera.position.set(Math.sin(viewAzimuth) * distance, 0, Math.cos(viewAzimuth) * distance); camera.lookAt(0, 0, 0); camera.updateProjectionMatrix();
      renderer.setSize(w, h, false); sync();
    });
    resize.observe(element);
    const intersection = new IntersectionObserver(entries => { visible = entries[0].isIntersecting; sync(); });
    intersection.observe(element);
    const motionChange = () => { setReduced(media.matches); sync(); };
    media.addEventListener('change', motionChange);
    document.addEventListener('visibilitychange', sync);
    const contextLost = (event: Event) => { event.preventDefault(); lost = true; setFailed(true); cancelAnimationFrame(frame); };
    renderer.domElement.addEventListener('webglcontextlost', contextLost);
    return () => {
      disposed = true; cancelAnimationFrame(frame); syncRef.current = null;
      resize.disconnect(); intersection.disconnect(); media.removeEventListener('change', motionChange);
      document.removeEventListener('visibilitychange', sync);
      renderer.domElement.removeEventListener('webglcontextlost', contextLost);
      globe.traverse(object => { if (object instanceof THREE.Mesh) { object.geometry.dispose(); (object.material as THREE.Material).dispose(); } });
      renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove();
    };
  }, [world]);

  return <div className="world-art world-art--survey">
    <div className="atmosphere-preview" aria-hidden="true" style={{ background: atmosphereBackground(world) }} />
    <div className="planet-preview" ref={host} role="img" aria-label={`${world.name}: illustrative globe, ${world.conditions.timeOfDay.toLowerCase()}, ${world.conditions.weather.toLowerCase()}`} />
    {failed && <div className="planet-fallback" aria-hidden="true" style={{ background: `radial-gradient(circle at 30% 25%, ${world.terrain.colors[0]}, ${world.terrain.colors[2]} 60%, #101820)` }} />}
    <span className="art-coordinate">{world.conditions.timeOfDay} / {world.conditions.weather}</span>
    {failed && <span className="art-caption">Static preview</span>}
    {!failed && <button className="preview-motion" type="button" disabled={reduced} aria-pressed={paused || reduced} onClick={() => {
      const next = !paused; pausedRef.current = next; setPaused(next); syncRef.current?.();
    }}>{reduced ? 'Reduced motion' : paused ? 'Resume rotation' : 'Pause rotation'}</button>}
  </div>;
}
