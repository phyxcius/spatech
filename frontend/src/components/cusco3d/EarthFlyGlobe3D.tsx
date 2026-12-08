import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createEarthGlobeTexture } from './cusco3dMaterials.ts';

export interface EarthFlyGlobe3DProps {
  mode: 'FLY_IN' | 'INTERACTIVE';
  onFlyComplete?: () => void;
  onDiveToCusco?: () => void;
}

/**
 * Globo Terráqueo 3D interactivo para transición espacial "Google Earth" hacia Cusco, Perú.
 */
export const EarthFlyGlobe3D: React.FC<EarthFlyGlobe3DProps> = ({
  mode,
  onFlyComplete,
  onDiveToCusco,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const modeRef = useRef(mode);
  const onFlyCompleteRef = useRef(onFlyComplete);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    onFlyCompleteRef.current = onFlyComplete;
  }, [onFlyComplete]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#020817');

    const camera = new THREE.PerspectiveCamera(44, 1, 0.1, 120);
    camera.position.set(0.3, 0.45, modeRef.current === 'FLY_IN' ? 5.6 : 4.2);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.72;

    const sunLight = new THREE.DirectionalLight('#fff5db', 2.4);
    sunLight.position.set(6, 4, 7);
    scene.add(sunLight);

    const rimLight = new THREE.DirectionalLight('#38bdf8', 0.9);
    rimLight.position.set(-6, -2, -4);
    scene.add(rimLight);

    scene.add(new THREE.HemisphereLight('#93c5fd', '#041e42', 0.65));

    // Campo de estrellas cósmico
    const starCount = 320;
    const starGeo = new THREE.OctahedronGeometry(0.032, 0);
    const starMat = new THREE.MeshBasicMaterial({ color: '#e2e8f0' });
    const starsMesh = new THREE.InstancedMesh(starGeo, starMat, starCount);
    const starDummy = new THREE.Object3D();
    for (let i = 0; i < starCount; i++) {
      const phi = Math.acos(1 - (2 * (i + 0.5)) / starCount);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      const r = 18 + (i % 7) * 2.2;
      starDummy.position.set(
        r * Math.sin(phi) * Math.cos(theta),
        r * Math.cos(phi),
        r * Math.sin(phi) * Math.sin(theta)
      );
      const s = 0.65 + (i % 4) * 0.4;
      starDummy.scale.setScalar(s);
      starDummy.updateMatrix();
      starsMesh.setMatrixAt(i, starDummy.matrix);
    }
    starsMesh.instanceMatrix.needsUpdate = true;
    scene.add(starsMesh);

    // Globo Terráqueo 3D con textura continental + marcador luminoso Cusco
    const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const earthTex = createEarthGlobeTexture(maxAniso);
    const globeGroup = new THREE.Group();
    scene.add(globeGroup);

    const earthGeo = new THREE.SphereGeometry(1.45, 52, 36);
    const earthMat = new THREE.MeshPhysicalMaterial({
      map: earthTex,
      roughness: 0.38,
      metalness: 0.08,
      clearcoat: 0.52,
      clearcoatRoughness: 0.25,
      emissive: new THREE.Color('#092654'),
      emissiveIntensity: 0.16,
    });
    const earthMesh = new THREE.Mesh(earthGeo, earthMat);
    // Orientar Sudamérica / Cusco hacia cámara frontal
    earthMesh.rotation.y = -Math.PI * 0.92;
    earthMesh.rotation.x = 0.22;
    globeGroup.add(earthMesh);

    // Halo atmosférico azul dorado
    const atmoGeo = new THREE.SphereGeometry(1.52, 36, 24);
    const atmoMat = new THREE.MeshBasicMaterial({
      color: '#60a5fa',
      transparent: true,
      opacity: 0.14,
      side: THREE.BackSide,
    });
    const atmoMesh = new THREE.Mesh(atmoGeo, atmoMat);
    globeGroup.add(atmoMesh);

    // Anillo orbital astrolabio alrededor de la Tierra
    const orbitRingGeo = new THREE.TorusGeometry(1.88, 0.015, 10, 88);
    const orbitRingMat = new THREE.MeshBasicMaterial({
      color: '#f6c700',
      transparent: true,
      opacity: 0.68,
    });
    const orbitRing = new THREE.Mesh(orbitRingGeo, orbitRingMat);
    orbitRing.rotation.x = Math.PI * 0.42;
    orbitRing.rotation.y = -0.25;
    globeGroup.add(orbitRing);

    // Faro orbital sobre Cusco (-13.5167, -71.9788)
    const beaconGeo = new THREE.OctahedronGeometry(0.075, 0);
    const beaconMat = new THREE.MeshStandardMaterial({
      color: '#f6c700',
      emissive: new THREE.Color('#f59e0b'),
      emissiveIntensity: 1.1,
      roughness: 0.2,
      metalness: 0.85,
    });
    const beaconMesh = new THREE.Mesh(beaconGeo, beaconMat);
    beaconMesh.position.set(0.02, -0.34, 1.46);
    globeGroup.add(beaconMesh);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.enablePan = false;
    controls.minDistance = 2.05;
    controls.maxDistance = 7.2;
    controls.enabled = modeRef.current === 'INTERACTIVE';

    const updateSize = () => {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(container);

    let rafId = 0;
    let flyCompleted = false;
    const startMs = performance.now();
    const flyDurationMs = 1150;

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      const elapsed = now - startMs;

      if (modeRef.current === 'FLY_IN') {
        const rawT = Math.min(1, elapsed / flyDurationMs);
        const eased = rawT < 0.5 ? 4 * rawT * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 3) / 2;
        // Giro elegante hasta enfocar Cusco + descenso espacial hacia el valle
        globeGroup.rotation.y = -0.75 * (1 - eased);
        camera.position.set(
          0.35 * (1 - eased),
          0.48 * (1 - eased) - 0.18 * eased,
          5.6 - 3.65 * eased
        );
        camera.lookAt(0, -0.25 * eased, 0);
        orbitRing.rotation.z = elapsed * 0.0012;
        beaconMesh.rotation.y = elapsed * 0.004;
        beaconMesh.scale.setScalar(1 + Math.sin(elapsed * 0.01) * 0.22);

        if (rawT >= 1 && !flyCompleted) {
          flyCompleted = true;
          onFlyCompleteRef.current?.();
        }
      } else {
        globeGroup.rotation.y += 0.0032;
        orbitRing.rotation.z += 0.0045;
        beaconMesh.rotation.y += 0.03;
        controls.enabled = true;
        controls.update();
      }

      starsMesh.rotation.y = elapsed * 0.00008;
      renderer.render(scene, camera);
    };
    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      controls.dispose();
      earthGeo.dispose();
      earthMat.dispose();
      earthTex.dispose();
      atmoGeo.dispose();
      atmoMat.dispose();
      orbitRingGeo.dispose();
      orbitRingMat.dispose();
      beaconGeo.dispose();
      beaconMat.dispose();
      starGeo.dispose();
      starMat.dispose();
      envRT.dispose();
      pmrem.dispose();
      renderer.dispose();
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div className="relative w-full h-full bg-[#020817] overflow-hidden">
      <div ref={mountRef} className="w-full h-full" />
      {mode === 'INTERACTIVE' && onDiveToCusco && (
        <div className="absolute bottom-5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2">
          <button
            type="button"
            onClick={onDiveToCusco}
            className="min-h-[44px] px-5 rounded-full bg-[#F6C700] hover:bg-[#E4B800] text-[#041E42] border-2 border-white text-xs sm:text-sm font-extrabold shadow-xl cursor-pointer transition-transform active:scale-95"
          >
            Volar al Satélite Cusco
          </button>
        </div>
      )}
    </div>
  );
};
