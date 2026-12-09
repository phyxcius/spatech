import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Compass, Eye, EyeOff, RotateCcw } from 'lucide-react';
import { useI18n } from '../lib/i18n.tsx';
import { createCuscoMaterialKit } from './cusco3d/cusco3dMaterials.ts';
import {
  buildChasqui3D,
  buildCuscoValleyEnvironment,
  buildPortalLandmarks,
  type Cusco3DLandmarkAction,
  type Cusco3DScenarioId,
} from './cusco3d/cusco3dModels.ts';

interface CameraPreset {
  pos: [number, number, number];
  target: [number, number, number];
  label: string;
}

const SCENARIO_CAMERA_PRESETS: Record<Cusco3DScenarioId, CameraPreset> = {
  WELCOME: {
    pos: [0.4, 5.2, 16.5],
    target: [0, 0.85, 0],
    label: 'Universo La Chuspa · Cusco 3D',
  },
  HOME: {
    pos: [0, 7.2, 17.5],
    target: [0, 0.75, 0],
    label: 'Planetas Menú · Universo Cusco 3D',
  },
  ALOJAMIENTO: {
    pos: [-4.8, 4.4, 10.6],
    target: [-3.5, 1.8, -1.8],
    label: 'Planeta Alojamiento · Hoteles',
  },
  VUELOS: {
    pos: [2.2, 5.4, 11.2],
    target: [0.5, 2.2, -3.5],
    label: 'Planeta Vuelos · Aeropuerto CUZ',
  },
  ATRACCIONES: {
    pos: [5.4, 4.4, 10.8],
    target: [4.0, 1.5, -2.5],
    label: 'Planeta Atracciones · Machu Picchu',
  },
  COCHES: {
    pos: [6.8, 4.2, 9.8],
    target: [5.5, 2.0, 0.5],
    label: 'Planeta Alquiler 4x4 · Cusco',
  },
  TRASLADOS: {
    pos: [5.2, 3.8, 12.2],
    target: [4.5, 1.0, 4.5],
    label: 'Planeta Traslados VIP · Sprinter',
  },
  TAXI: {
    pos: [0.4, 3.2, 11.4],
    target: [0.2, 0.2, 4.8],
    label: 'Planeta Pedir Taxi · GPS',
  },
  COMERCIOS: {
    pos: [-5.4, 3.6, 11.0],
    target: [-4.5, 0.9, 3.8],
    label: 'Planeta Comercios · Flipcard',
  },
  MAPA_SKY: {
    pos: [-6.4, 5.8, 13.8],
    target: [-5.5, 0.4, -1.5],
    label: 'Planeta Google Earth Cusco 3D',
  },
  NEGOCIO: {
    pos: [-5.8, 6.2, 13.5],
    target: [0, 0.9, 0],
    label: 'Centro Comercial & Agencias 3D',
  },
  SOS: {
    pos: [0, 10.5, 13.0],
    target: [0, 0.7, 0],
    label: 'Red de Despacho Cusco 3D',
  },
  SEGUIMIENTO: {
    pos: [5.6, 5.6, 13.2],
    target: [0, 0.9, 0],
    label: 'Ruta Imperial en Vivo 3D',
  },
  ADMIN: {
    pos: [-3.2, 9.8, 14.5],
    target: [0, 0.7, 0],
    label: 'Torre de Control Cusco 3D',
  },
};

const PLANET_LABEL_META: Array<{
  id: Cusco3DLandmarkAction;
  label: string;
  sub: string;
  accentHex: string;
}> = [
  { id: 'CHASQUI', label: 'Chasqui · Hablar', sub: 'Agente Solar', accentHex: '#F6C700' },
  { id: 'ALOJAMIENTO', label: 'Alojamiento', sub: 'Hoteles · Earth', accentHex: '#F6C700' },
  { id: 'VUELOS', label: 'Vuelos', sub: 'LIM ↔ CUZ', accentHex: '#60A5FA' },
  { id: 'ATRACCIONES', label: 'Atracciones', sub: 'Machu Picchu', accentHex: '#4ADE80' },
  { id: 'COCHES', label: 'Alquiler coches', sub: '4x4 & SUV', accentHex: '#38BDF8' },
  { id: 'TRASLADOS', label: 'Traslados', sub: 'Sprinter VIP', accentHex: '#2DD4BF' },
  { id: 'TAXI', label: 'Pedir Taxi', sub: 'Autos GPS A→B', accentHex: '#FACC15' },
  { id: 'COMERCIOS', label: 'Comercios', sub: 'Flipcard', accentHex: '#FB7185' },
];

export interface CuscoGameWorld3DProps {
  scenario: Cusco3DScenarioId;
  darkMode: boolean;
  exploreMode: boolean;
  showPlanetLabels?: boolean;
  onToggleExploreMode?: () => void;
  onSelectLandmark?: (action: Cusco3DLandmarkAction) => void;
  showHud?: boolean;
}

export const CuscoGameWorld3D: React.FC<CuscoGameWorld3DProps> = ({
  scenario,
  darkMode,
  exploreMode,
  showPlanetLabels = false,
  onToggleExploreMode,
  onSelectLandmark,
  showHud = true,
}) => {
  const { t } = useI18n();
  const mountRef = useRef<HTMLDivElement>(null);
  const scenarioRef = useRef<Cusco3DScenarioId>(scenario);
  const darkModeRef = useRef<boolean>(darkMode);
  const onSelectRef = useRef(onSelectLandmark);
  const showPlanetLabelsRef = useRef<boolean>(showPlanetLabels || exploreMode);
  const exploreModeRef = useRef<boolean>(exploreMode);
  const labelRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const manualOverrideRef = useRef(false);
  const resetCamTriggerRef = useRef(0);

  const [hoveredInfo, setHoveredInfo] = useState<{
    action: Cusco3DLandmarkAction;
    label: string;
    subtitle: string;
  } | null>(null);
  const [hudCollapsed, setHudCollapsed] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  useEffect(() => {
    scenarioRef.current = scenario;
    manualOverrideRef.current = false;
  }, [scenario]);

  useEffect(() => {
    darkModeRef.current = darkMode;
  }, [darkMode]);

  useEffect(() => {
    onSelectRef.current = onSelectLandmark;
  }, [onSelectLandmark]);

  useEffect(() => {
    showPlanetLabelsRef.current = showPlanetLabels || exploreMode;
    exploreModeRef.current = exploreMode;
  }, [showPlanetLabels, exploreMode]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let isSoftwareGl = false;
    try {
      const probeCanvas = document.createElement('canvas');
      const glProbe = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
      if (glProbe) {
        const dbg = glProbe.getExtension('WEBGL_debug_renderer_info');
        const rendererStr = dbg
          ? String(glProbe.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '')
          : '';
        isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
        glProbe.getExtension('WEBGL_lose_context')?.loseContext();
      } else {
        isSoftwareGl = true;
      }
    } catch {
      isSoftwareGl = true;
    }

    let viewportW = Math.max(container.clientWidth || window.innerWidth, 1);
    let viewportH = Math.max(container.clientHeight || window.innerHeight, 1);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      return;
    }

    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(viewportW, viewportH);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';

    container.replaceChildren(renderer.domElement);

    const scene = new THREE.Scene();
    const initialSky = darkModeRef.current ? 0x030714 : 0x071738;
    scene.background = new THREE.Color(initialSky);
    scene.fog = new THREE.FogExp2(initialSky, darkModeRef.current ? 0.0085 : 0.0072);

    const camera = new THREE.PerspectiveCamera(48, viewportW / viewportH, 0.1, 260);
    const startPreset = SCENARIO_CAMERA_PRESETS[scenarioRef.current] || SCENARIO_CAMERA_PRESETS.HOME;
    camera.position.set(...startPreset.pos);
    camera.layers.enable(0);
    camera.layers.enable(1);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = darkModeRef.current ? 0.65 : 0.9;

    // 3-point Cosmic Solar Lighting
    const hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x162447, 0.85);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xffe7a8, 2.85);
    sunLight.position.set(16, 20, 14);
    if (!isSoftwareGl) {
      sunLight.castShadow = true;
      sunLight.shadow.mapSize.set(1024, 1024);
      sunLight.shadow.camera.near = 2;
      sunLight.shadow.camera.far = 70;
      sunLight.shadow.camera.left = -16;
      sunLight.shadow.camera.right = 16;
      sunLight.shadow.camera.top = 16;
      sunLight.shadow.camera.bottom = -16;
      sunLight.shadow.bias = -0.0005;
    }
    scene.add(sunLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.05);
    rimLight.position.set(-14, 8, -18);
    scene.add(rimLight);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.065;
    controls.target.set(...startPreset.target);
    controls.minDistance = 5.5;
    controls.maxDistance = 32;
    controls.maxPolarAngle = Math.PI * 0.72;
    controls.minPolarAngle = 0.2;
    controls.enablePan = false;
    controls.update();

    const handleControlStart = () => {
      manualOverrideRef.current = true;
    };
    controls.addEventListener('start', handleControlStart);

    const maxAniso = Math.min(renderer.capabilities.getMaxAnisotropy(), isSoftwareGl ? 2 : 8);
    const mats = createCuscoMaterialKit(maxAniso, isSoftwareGl);
    const geometries: THREE.BufferGeometry[] = [];
    const hitMeshes: THREE.Mesh[] = [];

    const cosmicEnv = buildCuscoValleyEnvironment(mats, geometries, darkModeRef.current);
    scene.add(cosmicEnv.envGroup);

    const chasqui = buildChasqui3D(mats, geometries, hitMeshes);
    scene.add(chasqui.root);

    const planets = buildPortalLandmarks(mats, geometries, hitMeshes);
    planets.forEach((entry) => scene.add(entry.group));

    // Raycaster on Layer 1 hit proxies
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    const pointerNdc = new THREE.Vector2(-99, -99);
    let lastHoverAction: Cusco3DLandmarkAction | null = null;
    let lastRaycastTime = 0;
    let downX = 0;
    let downY = 0;

    const updatePointerNdc = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    };

    const pickHit = (): {
      action: Cusco3DLandmarkAction;
      label: string;
      subtitle: string;
    } | null => {
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(hitMeshes, false);
      if (hits.length === 0) return null;
      const data = hits[0].object.userData as {
        action?: Cusco3DLandmarkAction;
        label?: string;
        subtitle?: string;
      };
      if (!data.action || !data.label) return null;
      return {
        action: data.action,
        label: data.label,
        subtitle: data.subtitle || '',
      };
    };

    const handlePointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastRaycastTime < 48) return;
      lastRaycastTime = now;
      updatePointerNdc(e.clientX, e.clientY);
      const hit = pickHit();
      if ((hit?.action ?? null) !== lastHoverAction) {
        lastHoverAction = hit?.action ?? null;
        renderer.domElement.style.cursor = hit ? 'pointer' : 'grab';
        setHoveredInfo(hit);
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const handlePointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (dist >= 7) return;
      updatePointerNdc(e.clientX, e.clientY);
      const hit = pickHit();
      if (hit) {
        onSelectRef.current?.(hit.action);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'r' || e.key === 'R') {
        manualOverrideRef.current = false;
      } else if (e.key === 'h' || e.key === 'H') {
        setHudCollapsed((v) => !v);
      }
    };

    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('keydown', handleKeyDown);

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        viewportW = Math.max(entry.contentRect.width, 1);
        viewportH = Math.max(entry.contentRect.height, 1);
        camera.aspect = viewportW / viewportH;
        camera.updateProjectionMatrix();
        renderer.setSize(viewportW, viewportH);
      }
    });
    ro.observe(container);

    // Pre-allocated math helpers (zero allocations inside tick)
    const _dummy = new THREE.Object3D();
    const _projVec = new THREE.Vector3();
    const _targetCam = new THREE.Vector3();
    const _targetLook = new THREE.Vector3();
    const _dayCosmos = new THREE.Color(0x071738);
    const _nightCosmos = new THREE.Color(0x030714);

    const clock = new THREE.Clock();
    let elapsed = 0;
    let lastResetCount = resetCamTriggerRef.current;
    let rafId = 0;
    let timerId = 0;
    let cancelled = false;
    let contextLost = false;

    const gl = renderer.getContext() as WebGL2RenderingContext | WebGLRenderingContext;
    const isWebGL2 =
      typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;

    const afterDraw = (next: () => void) => {
      if (cancelled || contextLost) return;
      if (!isSoftwareGl) {
        rafId = requestAnimationFrame(next);
        return;
      }
      if (isWebGL2) {
        const gl2 = gl as WebGL2RenderingContext;
        const fence = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
        if (fence) {
          gl2.flush();
          const poll = () => {
            if (cancelled || contextLost) {
              gl2.deleteSync(fence);
              return;
            }
            const status = gl2.clientWaitSync(fence, 0, 0);
            if (status === gl2.TIMEOUT_EXPIRED) {
              timerId = window.setTimeout(poll, 16);
            } else {
              gl2.deleteSync(fence);
              timerId = window.setTimeout(next, 55);
            }
          };
          poll();
          return;
        }
      }
      timerId = window.setTimeout(next, 75);
    };

    const projectToLabel = (id: string, worldX: number, worldY: number, worldZ: number) => {
      const btn = labelRefs.current[id];
      if (!btn) return;
      if (!showPlanetLabelsRef.current) {
        btn.style.opacity = '0';
        btn.style.pointerEvents = 'none';
        return;
      }
      _projVec.set(worldX, worldY, worldZ).project(camera);
      if (_projVec.z > 1 || _projVec.z < -1) {
        btn.style.opacity = '0';
        btn.style.pointerEvents = 'none';
        return;
      }
      const rawX = ((_projVec.x + 1) * 0.5) * viewportW;
      const rawY = ((-_projVec.y + 1) * 0.5) * viewportH;
      const minTopY = exploreModeRef.current ? 156 : 124;
      const maxBotY = viewportH - 104;
      const clampedX = Math.max(58, Math.min(viewportW - 58, rawX));
      const clampedY = Math.max(minTopY, Math.min(maxBotY, rawY));
      btn.style.transform = `translate3d(${clampedX.toFixed(1)}px, ${clampedY.toFixed(1)}px, 0) translate(-50%, -100%)`;
      btn.style.opacity = '1';
      btn.style.pointerEvents = 'auto';
    };

    const tick = () => {
      if (cancelled || contextLost) return;
      const dt = Math.min(clock.getDelta(), 0.1);
      elapsed += dt;

      if (resetCamTriggerRef.current !== lastResetCount) {
        lastResetCount = resetCamTriggerRef.current;
        manualOverrideRef.current = false;
      }

      // 1. Deep Cosmic Sky Blend
      const isNight = darkModeRef.current;
      const bgColor = scene.background as THREE.Color;
      bgColor.lerp(isNight ? _nightCosmos : _dayCosmos, 1 - Math.exp(-5 * dt));
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.copy(bgColor);
      }

      // 2. Smooth Camera Fly-To Scenario unless user took manual orbit control
      if (!manualOverrideRef.current) {
        const preset =
          SCENARIO_CAMERA_PRESETS[scenarioRef.current] || SCENARIO_CAMERA_PRESETS.HOME;
        const isWide = viewportW < 640 ? 1.18 : 1.0;
        _targetCam.set(preset.pos[0], preset.pos[1], preset.pos[2] * isWide);
        _targetLook.set(preset.target[0], preset.target[1], preset.target[2]);
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _targetCam.x, 4.2, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _targetCam.y, 4.2, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _targetCam.z, 4.2, dt);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, _targetLook.x, 4.8, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, _targetLook.y, 4.8, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, _targetLook.z, 4.8, dt);
      }

      // 3. Running 3D Chasqui Astrolabe Core
      const stride = Math.sin(elapsed * 7.2);
      chasqui.leftLegPivot.rotation.x = stride * 0.68;
      chasqui.rightLegPivot.rotation.x = -stride * 0.68;
      chasqui.leftArmPivot.rotation.x = -stride * 0.55;
      chasqui.rightArmPivot.rotation.x = stride * 0.55 - 0.35;
      chasqui.bodyGroup.position.y = 0.92 + Math.abs(Math.sin(elapsed * 7.2)) * 0.14;
      chasqui.bodyGroup.rotation.x = 0.14;
      chasqui.bodyGroup.rotation.y = Math.sin(elapsed * 0.65) * 0.25;
      chasqui.ringMesh.rotation.z = elapsed * 0.55;

      // 4. Slow Astrolabe Ring & Starfield Drift
      cosmicEnv.starsMesh.rotation.y = elapsed * 0.015;
      cosmicEnv.astrolabeRings.forEach((ring, idx) => {
        ring.rotation.z += dt * (idx % 2 === 0 ? 0.09 : -0.07);
      });

      // 5. Orbit & Spin all 8 Floating Menu Planets
      for (let i = 0; i < planets.length; i++) {
        const p = planets[i];
        const curAng = p.orbitAngle + elapsed * p.orbitSpeed;
        const px = Math.cos(curAng) * p.orbitRadius;
        const pz = Math.sin(curAng) * p.orbitRadius;
        const py = p.baseY + Math.sin(elapsed * 1.45 + p.bobPhase) * p.bobAmplitude;
        p.group.position.set(px, py, pz);

        const isHover = lastHoverAction === p.id;
        const targetScale = isHover ? 1.18 : 1.0;
        const nextScale = THREE.MathUtils.damp(p.group.scale.x, targetScale, 8, dt);
        p.group.scale.setScalar(nextScale);

        p.planetMesh.rotation.y += dt * (isHover ? p.spinSpeed * 2.2 : p.spinSpeed);
        p.ringMesh.rotation.z += dt * 0.32;
        p.beaconMesh.rotation.y = elapsed * 1.8 + i;
        if (p.satellitePivot) {
          p.satellitePivot.rotation.y = elapsed * 0.95 + i * 0.7;
        }

        projectToLabel(p.id, px, py + p.labelOffsetY * nextScale, pz);
      }

      // Project Chasqui center badge cleanly
      projectToLabel(
        'CHASQUI',
        chasqui.root.position.x,
        chasqui.root.position.y + 2.75,
        chasqui.root.position.z
      );

      // 6. Floating golden Inti Stardust Motes
      const motes = cosmicEnv.moteBaseData;
      for (let i = 0; i < motes.length; i++) {
        const m = motes[i];
        _dummy.position.set(
          m.x + Math.cos(elapsed * 0.45 + m.phase) * 0.38,
          m.y + Math.sin(elapsed * m.speed + m.phase) * 0.35,
          m.z + Math.sin(elapsed * 0.4 + m.phase) * 0.38
        );
        _dummy.rotation.set(elapsed * 0.8 + m.phase, elapsed * 1.1, 0);
        _dummy.scale.setScalar(0.65 + 0.3 * Math.sin(elapsed * 2.0 + m.phase));
        _dummy.updateMatrix();
        cosmicEnv.floatingMotes.setMatrixAt(i, _dummy.matrix);
      }
      cosmicEnv.floatingMotes.instanceMatrix.needsUpdate = true;

      controls.update();
      renderer.render(scene, camera);
      afterDraw(tick);
    };

    const handleContextLost = (ev: Event) => {
      ev.preventDefault();
      contextLost = true;
      cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
    };

    const handleContextRestored = () => {
      contextLost = false;
      clock.getDelta();
      afterDraw(tick);
    };

    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    afterDraw(tick);

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      ro.disconnect();
      controls.removeEventListener('start', handleControlStart);
      controls.dispose();
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      window.removeEventListener('keydown', handleKeyDown);

      hitMeshes.forEach((m) => {
        if (m.material instanceof THREE.Material) m.material.dispose();
      });
      geometries.forEach((g) => g.dispose());
      mats.dispose();
      envTarget.dispose();
      pmrem.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const scenarioMeta = SCENARIO_CAMERA_PRESETS[scenario] || SCENARIO_CAMERA_PRESETS.HOME;

  return (
    <div
      className="fixed inset-0 z-0 overflow-hidden select-none"
      aria-label="Universo 3D interactivo La Chuspa Cusco"
    >
      <div ref={mountRef} className="w-full h-full" />

      {/* Etiquetas 3D proyectadas sobre cada Planeta Menú flotante (60fps sin re-renders React) */}
      <div className="pointer-events-none fixed inset-0 z-[15] overflow-hidden">
        {PLANET_LABEL_META.map((item) => {
          const i18nMap: Record<Cusco3DLandmarkAction, { label: string; sub: string }> = {
            CHASQUI: { label: t.planetChasquiLabel, sub: t.planetChasquiSub },
            ALOJAMIENTO: { label: t.planetStayLabel, sub: t.planetStaySub },
            VUELOS: { label: t.planetFlightsLabel, sub: t.planetFlightsSub },
            ATRACCIONES: { label: t.planetAttractionsLabel, sub: t.planetAttractionsSub },
            COCHES: { label: t.planetCarsLabel, sub: t.planetCarsSub },
            TRASLADOS: { label: t.planetTransfersLabel, sub: t.planetTransfersSub },
            TAXI: { label: t.planetTaxiLabel, sub: t.planetTaxiSub },
            COMERCIOS: { label: t.planetShopsLabel, sub: t.planetShopsSub },
          };
          const localized = i18nMap[item.id] || { label: item.label, sub: item.sub };
          return (
            <button
              key={item.id}
              ref={(el) => {
                labelRefs.current[item.id] = el;
              }}
              type="button"
              onClick={() => onSelectLandmark?.(item.id)}
              style={{ opacity: 0, willChange: 'transform, opacity' }}
              className="absolute top-0 left-0 game3d-tile px-2.5 py-1.5 rounded-2xl bg-[#041E42]/92 hover:bg-[#0A2B5C] border-2 border-[#F6C700]/80 text-white shadow-xl flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: item.accentHex }}
              />
              <span className="text-[11px] font-extrabold text-white whitespace-nowrap leading-none">
                {localized.label}
              </span>
              <span className="hidden sm:inline text-[9.5px] font-bold text-[#F6C700] whitespace-nowrap leading-none">
                · {localized.sub}
              </span>
            </button>
          );
        })}
      </div>

      {/* Tarjeta flotante de planeta seleccionado al pasar el puntero (oculta en Home y Exploración para cero colisiones) */}
      {hoveredInfo && showHud && !exploreMode && scenario !== 'HOME' && (
        <div className="pointer-events-none fixed top-20 left-1/2 -translate-x-1/2 z-[35]">
          <div className="game3d-card px-4 py-2 rounded-2xl bg-[#041E42]/95 border-2 border-[#F6C700] text-white shadow-xl flex items-center gap-2.5">
            <Compass className="w-4 h-4 text-[#F6C700] shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-[#F6C700] leading-tight">
                Planeta {hoveredInfo.label}
              </p>
              <p className="text-[10px] text-[#FAF7F0] leading-tight">
                {hoveredInfo.subtitle} · Toca para abrir Vista Sky
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Dock táctil de Universo 3D */}
      {showHud && (
        <div
          className={`pointer-events-auto fixed z-[40] flex flex-col items-end gap-1.5 ${
            scenario === 'WELCOME'
              ? 'top-[72px] right-4'
              : exploreMode
              ? 'right-3 bottom-5'
              : 'right-3 bottom-[86px] sm:bottom-5'
          }`}
        >
          {!hudCollapsed && (
            <div className="game3d-card rounded-2xl bg-[#041E42]/95 border-2 border-[#F6C700]/75 px-3 py-2 text-white flex items-center gap-2">
              <div className="min-w-0 pr-1">
                <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-[#F6C700]">
                  Universo 3D Cusco
                </p>
                <p className="text-[11px] font-bold text-white truncate max-w-[180px]">
                  {scenarioMeta.label}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  resetCamTriggerRef.current += 1;
                }}
                title="Centrar órbita 3D (R)"
                aria-label="Centrar cámara 3D"
                className="w-8 h-8 rounded-xl bg-white/15 hover:bg-white/25 border border-[#F6C700]/50 flex items-center justify-center text-[#F6C700] sf-arcade-btn"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              {onToggleExploreMode && (
                <button
                  type="button"
                  onClick={onToggleExploreMode}
                  className="min-h-[32px] px-2.5 rounded-xl bg-[#F6C700] hover:bg-[#FFD426] text-[#041E42] text-[11px] font-extrabold flex items-center gap-1 whitespace-nowrap sf-arcade-btn"
                >
                  {exploreMode ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  <span>{exploreMode ? 'Ver Menús' : 'Universo 3D'}</span>
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => setHudCollapsed((v) => !v)}
            aria-label={hudCollapsed ? 'Mostrar control 3D' : 'Ocultar control 3D'}
            className="min-h-[30px] px-3 rounded-xl bg-[#041E42]/95 border-2 border-[#F6C700]/70 text-[10px] font-extrabold text-[#F6C700] shadow-lg sf-arcade-btn"
          >
            {hudCollapsed ? 'Universo 3D ▾' : 'Ocultar HUD 3D (H)'}
          </button>
        </div>
      )}
    </div>
  );
};
