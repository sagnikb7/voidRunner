import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { ShipModel } from '../engine/ShipModel';

interface ShipPreviewProps {
  skinColor: string;
  accentColor: string;
  width?: number;
  height?: number;
}

export const ShipPreview: React.FC<ShipPreviewProps> = ({
  skinColor,
  accentColor,
  width = 400,
  height = 300
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const shipModelRef = useRef<ShipModel | null>(null);
  const mouseRef = useRef({ down: false, x: 0, y: 0 });
  const rotationRef = useRef({ x: 0, y: 0 });
  const animationRef = useRef<number>();
  const renderRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    // Setup scene
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x171e22);
    sceneRef.current = scene;

    // Setup camera
    const camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 1000);
    camera.position.set(13, 7, 20);
    camera.lookAt(0, 0, 0);
    // Setup renderer
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderRef.current = () => renderer.render(scene, camera);
    const resize = new ResizeObserver(() => {
      const actualWidth = containerRef.current?.clientWidth || width;
      camera.aspect = actualWidth / height;
      const halfFov = THREE.MathUtils.degToRad(camera.fov / 2);
      const fitAngle = Math.min(halfFov, Math.atan(Math.tan(halfFov) * camera.aspect));
      camera.position.set(8, 4, 12).normalize().multiplyScalar(7 / Math.sin(fitAngle));
      camera.lookAt(0, 0, 0);
      camera.updateProjectionMatrix();
      renderer.setSize(actualWidth, height);
      renderer.render(scene, camera);
    });
    resize.observe(containerRef.current);
    containerRef.current.appendChild(renderer.domElement);

    // Lighting
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.7);
    scene.add(ambientLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.0);
    keyLight.position.set(5, 10, 7);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xaabccc, 0.6);
    fillLight.position.set(-5, 5, -5);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xd4c5a5, 0.4);
    rimLight.position.set(0, -5, -10);
    scene.add(rimLight);

    // Add ship model
    const shipModel = new ShipModel(skinColor, accentColor);
    shipModel.group.position.y = 0;
    scene.add(shipModel.group);
    shipModelRef.current = shipModel;

    // Grid platform for context
    // const gridHelper = new THREE.GridHelper(20, 20, 0x00ffff, 0x003333);
    // gridHelper.position.y = -2;
    // scene.add(gridHelper);

    // Mouse controls
    const handleMouseDown = (e: PointerEvent) => {
      mouseRef.current.down = true;
      mouseRef.current.x = e.clientX;
      mouseRef.current.y = e.clientY;
    };

    const handleMouseMove = (e: PointerEvent) => {
      if (!mouseRef.current.down) return;

      const deltaX = e.clientX - mouseRef.current.x;
      const deltaY = e.clientY - mouseRef.current.y;

      rotationRef.current.y += deltaX * 0.01;
      rotationRef.current.x += deltaY * 0.01;

      // Clamp vertical rotation
      rotationRef.current.x = Math.max(-Math.PI / 3, Math.min(Math.PI / 3, rotationRef.current.x));

      mouseRef.current.x = e.clientX;
      mouseRef.current.y = e.clientY;
    };

    const handleMouseUp = () => {
      mouseRef.current.down = false;
    };

    const canvas = renderer.domElement;
    canvas.addEventListener('pointerdown', handleMouseDown);
    window.addEventListener('pointermove', handleMouseMove);
    window.addEventListener('pointerup', handleMouseUp);
    window.addEventListener('pointercancel', handleMouseUp);

    // Animation loop
    const animate = () => {
      if (!shipModelRef.current) return;

      // Auto-rotate if not dragging
      if (!mouseRef.current.down && !reducedMotion.matches && document.activeElement !== containerRef.current) {
        rotationRef.current.y += 0.003;
      }

      // Apply rotation
      shipModelRef.current.group.rotation.y = rotationRef.current.y;
      shipModelRef.current.group.rotation.x = rotationRef.current.x;

      // Gentle bobbing animation
      shipModelRef.current.group.position.y = 0;

      // Pulse engine glow
      const pulse = Math.sin(Date.now() * 0.002) * 0.5 + 2.5;
      shipModelRef.current.setThrusterGlow(pulse, pulse);

      renderer.render(scene, camera);
      animationRef.current = requestAnimationFrame(animate);
    };
    animate();

    // Cleanup
    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
      canvas.removeEventListener('pointerdown', handleMouseDown);
      window.removeEventListener('pointermove', handleMouseMove);
      window.removeEventListener('pointerup', handleMouseUp);
      window.removeEventListener('pointercancel', handleMouseUp);
      resize.disconnect();
      shipModelRef.current?.dispose();
      shipModelRef.current = null;
      renderRef.current = null;
      if (containerRef.current && renderer.domElement.parentNode) {
        containerRef.current.removeChild(renderer.domElement);
      }
      renderer.dispose();
      renderer.forceContextLoss();
    };
  }, [width, height]); // Only re-initialize if size changes

  // Update ship color when skinColor prop changes
  useEffect(() => {
    if (!shipModelRef.current || !sceneRef.current) return;

    // Remove old ship
    sceneRef.current.remove(shipModelRef.current.group);
    shipModelRef.current.dispose();

    // Create new ship with new color
    const newShip = new ShipModel(skinColor, accentColor);
    newShip.group.position.y = shipModelRef.current.group.position.y;
    newShip.group.rotation.copy(shipModelRef.current.group.rotation);
    sceneRef.current.add(newShip.group);
    shipModelRef.current = newShip;
    renderRef.current?.();
  }, [skinColor, accentColor]);

  return (
    <div id="ship-preview-wrapper">
      <div id="ship-preview-canvas" ref={containerRef} tabIndex={0} role="group" aria-label="Aircraft preview. Drag or use arrow keys to rotate." onKeyDown={e => {
        if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
        e.preventDefault();
        if (e.key === 'ArrowLeft') rotationRef.current.y -= .15;
        if (e.key === 'ArrowRight') rotationRef.current.y += .15;
        if (e.key === 'ArrowUp') rotationRef.current.x = Math.max(-Math.PI / 3, rotationRef.current.x - .1);
        if (e.key === 'ArrowDown') rotationRef.current.x = Math.min(Math.PI / 3, rotationRef.current.x + .1);
      }} />
      <div id="ship-preview-hint">DRAG OR USE ARROW KEYS TO ROTATE</div>
    </div>
  );
};
