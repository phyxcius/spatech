import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Compass, Eye, EyeOff, RotateCcw } from 'lucide-react';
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
    pos: [0.6, 5.2, 13.8],
    target: [0, 1.35, -0.8],
    label: 'Ciudadela Imperial del Cusco 3D',
  },
  HOME: {
    pos: [0, 3.6, 8.6],
    target: [0, 1.3, 0.2],
    label: 'Plaza del Chasqui · La Chuspa 3D',
  },
  ALOJAMIENTO: {
    pos: [-2.4, 3.3, 1.4],
    target: [-6.8, 1.35, -3.2],
    label: 'Distrito Hotelero & Casonas 3D',
  },
  VUELOS: {
    pos: [2.2, 3.8, 1.8],
    target: [6.8, 1.5, -3.4],
    label: 'Aeropuerto CUZ · Rutas Aéreas 3D',
  },
  ATRACCIONES: {
    pos: [0.4, 3.8, -1.8],
    target: [0, 1.35, -6.9],
    label: 'Machu Picchu & Tren Vistadome 3D',
  },
  COCHES: {
    pos: [-2.5, 2.9, 7.6],
    target: [-6.9, 1.0, 3.3],
    label: 'Expedición 4x4 & Rent a Car 3D',
  },
  TRASLADOS: {
    pos: [2.4, 3.1, 7.8],
    target: [6.9, 1.1, 3.3],
    label: 'Traslados VIP & Sprinter 3D',
  },
  TAXI: {
    pos: [2.5, 2.9, 7.6],
    target: [6.9, 1.05, 3.3],
    label: 'Central Taxi & Sky View 3D',
  },
  COMERCIOS: {
    pos: [0.2, 3.1, 11.4],
    target: [0, 1.15, 6.9],
    label: 'Pabellón de Comercios Cusco 3D',
  },
  MAPA_SKY: {
    pos: [0, 13.8, 14.2],
    target: [0, 0.5, 0],
    label: 'Vista Aérea Sky View Cusco 3D',
  },
  NEGOCIO: {
    pos: [-5.5, 6.2, 11.5],
    target: [0, 1.1, 0],
    label: 'Centro Comercial & Agencias 3D',
  },
  SOS: {
    pos: [0, 10.5, 11.2],
    target: [0, 0.9, 0],
    label: 'Red de Despacho Cusco 3D',
  },
  SEGUIMIENTO: {
    pos: [5.6, 5.4, 11.6],
    target: [0, 1.1, 0],
    label: 'Ruta Imperial en Vivo 3D',
  },
  ADMIN: {
    pos: [-3.2, 9.6, 13.0],
    target: [0, 0.8, 0],
    label: 'Torre de Control Cusco 3D',
  },
};

export interface CuscoGameWorld3DProps {
  scenario: Cusco3DScenarioId;
  darkMode: boolean;
  exploreMode: boolean;
  onToggleExploreMode?: () => void;
  onSelectLandmark?: (action: Cusco3DLandmarkAction) => void;
  showHud?: boolean;
}

export const CuscoGameWorld3D: React.FC<CuscoGameWorld3DProps> = ({
  scenario,
  darkMode,
  exploreMode,
  onToggleExploreMode,
  onSelectLandmark,
  showHud = true,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const scenarioRef = useRef<Cusco3DScenarioId>(scenario);
  const darkModeRef = useRef<boolean>(darkMode);
  const onSelectRef = useRef(onSelectLandmark);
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
    // Smoothly fly camera to the new scenario diorama when user navigates menus
    manualOverrideRef.current = false;
  }, [scenario]);

  useEffect(() => {
    darkModeRef.current = darkMode;
  }, [darkMode]);

  useEffect(() => {
    onSelectRef.current = onSelectLandmark;
  }, [onSelectLandmark]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // 1. Software vs Hardware GPU probe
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

    const width = Math.max(container.clientWidth || window.innerWidth, 1);
    const height = Math.max(container.clientHeight || window.innerHeight, 1);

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
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';

    container.replaceChildren(renderer.domElement);

    const scene = new THREE.Scene();
    const initialSky = darkModeRef.current ? 0x0d1512 : 0xcbe0f2;
    scene.background = new THREE.Color(initialSky);
    scene.fog = new THREE.FogExp2(initialSky, darkModeRef.current ? 0.017 : 0.0145);

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 240);
    const startPreset = SCENARIO_CAMERA_PRESETS[scenarioRef.current] || SCENARIO_CAMERA_PRESETS.HOME;
    camera.position.set(...startPreset.pos);
    camera.layers.enable(0);
    camera.layers.enable(1);

    // PMREM procedural studio environment for crisp gold & blue speculars
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = darkModeRef.current ? 0.55 : 0.9;

    // 3-point lighting rig (Sun key, Andean sky fill, Imperial rim)
    const hemiLight = new THREE.HemisphereLight(
      darkModeRef.current ? 0x3b5875 : 0xdfeeff,
      darkModeRef.current ? 0x162218 : 0x5c6848,
      darkModeRef.current ? 0.45 : 0.72
    );
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(
      darkModeRef.current ? 0xd9c282 : 0xfff0d2,
      darkModeRef.current ? 1.85 : 2.95
    );
    sunLight.position.set(16, 22, 12);
    if (!isSoftwareGl) {
      sunLight.castShadow = true;
      sunLight.shadow.mapSize.set(1024, 1024);
      sunLight.shadow.camera.near = 2;
      sunLight.shadow.camera.far = 65;
      sunLight.shadow.camera.left = -18;
      sunLight.shadow.camera.right = 18;
      sunLight.shadow.camera.top = 18;
      sunLight.shadow.camera.bottom = -18;
      sunLight.shadow.bias = -0.0006;
    }
    scene.add(sunLight);

    const rimLight = new THREE.DirectionalLight(0x60a5fa, darkModeRef.current ? 0.75 : 0.55);
    rimLight.position.set(-14, 9, -18);
    scene.add(rimLight);

    // OrbitControls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.065;
    controls.target.set(...startPreset.target);
    controls.minDistance = 4.2;
    controls.maxDistance = 30;
    controls.maxPolarAngle = Math.PI * 0.465;
    controls.minPolarAngle = 0.2;
    controls.enablePan = false;
    controls.update();

    const handleControlStart = () => {
      manualOverrideRef.current = true;
    };
    controls.addEventListener('start', handleControlStart);

    // Build Cusco Materials & 3D Diorama Models
    const maxAniso = Math.min(renderer.capabilities.getMaxAnisotropy(), isSoftwareGl ? 2 : 8);
    const mats = createCuscoMaterialKit(maxAniso, isSoftwareGl);
    const geometries: THREE.BufferGeometry[] = [];
    const hitMeshes: THREE.Mesh[] = [];

    const valley = buildCuscoValleyEnvironment(mats, geometries, darkModeRef.current);
    scene.add(valley.envGroup);

    const chasqui = buildChasqui3D(mats, geometries, hitMeshes);
    scene.add(chasqui.root);

    const landmarks = buildPortalLandmarks(mats, geometries, hitMeshes);
    landmarks.forEach((entry) => scene.add(entry.group));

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
      if (dist >= 6) return;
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

    // ResizeObserver
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(entry.contentRect.width, 1);
        const h = Math.max(entry.contentRect.height, 1);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    ro.observe(container);

    // Pre-allocated animation helpers (zero allocations inside tick)
    const _dummy = new THREE.Object3D();
    const _targetCam = new THREE.Vector3();
    const _targetLook = new THREE.Vector3();
    const _daySky = new THREE.Color(0xcbe0f2);
    const _nightSky = new THREE.Color(0x0d1512);
    const _daySunColor = new THREE.Color(0xfff0d2);
    const _nightSunColor = new THREE.Color(0xd9c282);
    const _dayHemiSky = new THREE.Color(0xdfeeff);
    const _nightHemiSky = new THREE.Color(0x3b5875);

    const clock = new THREE.Clock();
    let elapsed = 0;
    let lastResetCount = resetCamTriggerRef.current;
    let rafId = 0;
    let timerId = 0;
    let cancelled = false;
    let contextLost = false;

    const gl = renderer.getContext() as WebGL2RenderingContext | WebGLRenderingContext;
    const isWebGL2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;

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

    const tick = () => {
      if (cancelled || contextLost) return;
      const dt = Math.min(clock.getDelta(), 0.1);
      elapsed += dt;

      if (resetCamTriggerRef.current !== lastResetCount) {
        lastResetCount = resetCamTriggerRef.current;
        manualOverrideRef.current = false;
      }

      // 1. Theme sky/light smooth blend
      const isNight = darkModeRef.current;
      const bgColor = scene.background as THREE.Color;
      bgColor.lerp(isNight ? _nightSky : _daySky, 1 - Math.exp(-5 * dt));
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.copy(bgColor);
        scene.fog.density = THREE.MathUtils.damp(scene.fog.density, isNight ? 0.017 : 0.014, 5, dt);
      }
      sunLight.color.lerp(isNight ? _nightSunColor : _daySunColor, 1 - Math.exp(-5 * dt));
      sunLight.intensity = THREE.MathUtils.damp(sunLight.intensity, isNight ? 1.85 : 2.95, 5, dt);
      hemiLight.color.lerp(isNight ? _nightHemiSky : _dayHemiSky, 1 - Math.exp(-5 * dt));
      hemiLight.intensity = THREE.MathUtils.damp(hemiLight.intensity, isNight ? 0.45 : 0.72, 5, dt);
      scene.environmentIntensity = THREE.MathUtils.damp(scene.environmentIntensity, isNight ? 0.55 : 0.9, 5, dt);

      // 2. Smooth camera fly-to active scenario unless user took orbit control
      if (!manualOverrideRef.current) {
        const preset = SCENARIO_CAMERA_PRESETS[scenarioRef.current] || SCENARIO_CAMERA_PRESETS.HOME;
        _targetCam.set(preset.pos[0], preset.pos[1], preset.pos[2]);
        _targetLook.set(preset.target[0], preset.target[1], preset.target[2]);
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _targetCam.x, 4.2, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _targetCam.y, 4.2, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _targetCam.z, 4.2, dt);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, _targetLook.x, 4.8, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, _targetLook.y, 4.8, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, _targetLook.z, 4.8, dt);
      }

      // 3. Running 3D Chasqui stride & Pututu animation
      const stride = Math.sin(elapsed * 7.2);
      chasqui.leftLegPivot.rotation.x = stride * 0.68;
      chasqui.rightLegPivot.rotation.x = -stride * 0.68;
      chasqui.leftArmPivot.rotation.x = -stride * 0.55;
      chasqui.rightArmPivot.rotation.x = stride * 0.55 - 0.35;
      chasqui.bodyGroup.position.y = 0.92 + Math.abs(Math.sin(elapsed * 7.2)) * 0.14;
      chasqui.bodyGroup.rotation.x = 0.14;
      chasqui.bodyGroup.rotation.y = Math.sin(elapsed * 0.65) * 0.25;
      chasqui.ringMesh.rotation.z = elapsed * 0.55;

      // 4. Landmark micro-animations (plane banking, train shuttle, wheel spin, beacon bob)
      for (let i = 0; i < landmarks.length; i++) {
        const entry = landmarks[i];
        entry.beaconMesh.rotation.y = elapsed * 1.4 + i;
        entry.beaconMesh.position.y += Math.sin(elapsed * 2.8 + i) * 0.0022;

        if (entry.id === 'VUELOS' && entry.animatedSub) {
          entry.animatedSub.position.x = Math.sin(elapsed * 1.1) * 0.45;
          entry.animatedSub.position.y = 1.78 + Math.sin(elapsed * 2.2) * 0.14;
          entry.animatedSub.rotation.z = -Math.cos(elapsed * 1.1) * 0.2;
          entry.animatedSub.rotation.y = Math.sin(elapsed * 0.7) * 0.15;
        } else if (entry.id === 'ATRACCIONES' && entry.animatedSub) {
          entry.animatedSub.position.x = Math.sin(elapsed * 1.35) * 0.55;
        }
        if (entry.wheels) {
          for (let w = 0; w < entry.wheels.length; w++) {
            entry.wheels[w].rotation.x = elapsed * 3.8;
          }
        }
      }

      // 5. Floating golden Inti motes (zero allocation)
      const motes = valley.moteBaseData;
      for (let i = 0; i < motes.length; i++) {
        const m = motes[i];
        _dummy.position.set(
          m.x + Math.cos(elapsed * 0.45 + m.phase) * 0.35,
          m.y + Math.sin(elapsed * m.speed + m.phase) * 0.35,
          m.z + Math.sin(elapsed * 0.4 + m.phase) * 0.35
        );
        _dummy.rotation.set(elapsed * 0.8 + m.phase, elapsed * 1.1, 0);
        _dummy.scale.setScalar(0.65 + 0.3 * Math.sin(elapsed * 2.0 + m.phase));
        _dummy.updateMatrix();
        valley.floatingMotes.setMatrixAt(i, _dummy.matrix);
      }
      valley.floatingMotes.instanceMatrix.needsUpdate = true;

      // Highlight hovered landmark pedestal smoothly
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
      aria-label="Mundo 3D interactivo La Chuspa Cusco"
    >
      <div ref={mountRef} className="w-full h-full" />

      {/* Tarjeta flotante de edificio / personaje 3D seleccionado al pasar el puntero */}
      {hoveredInfo && showHud && (
        <div className="pointer-events-none fixed top-20 left-1/2 -translate-x-1/2 z-[35]">
          <div className="game3d-card px-4 py-2 rounded-2xl bg-[#041E42]/94 border-2 border-[#F6C700] text-white shadow-xl flex items-center gap-2.5">
            <Compass className="w-4 h-4 text-[#F6C700] shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-[#F6C700] leading-tight">
                {hoveredInfo.label}
              </p>
              <p className="text-[10px] text-[#E6E0D0] leading-tight">
                {hoveredInfo.subtitle} · Toca para abrir
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Dock táctil de Mundo 3D (sin backdrop-blur sobre WebGL) */}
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
            <div className="game3d-card rounded-2xl bg-[#041E42]/95 dark:bg-[#0E150F]/95 border-2 border-[#F6C700]/75 px-3 py-2 text-white flex items-center gap-2">
              <div className="min-w-0 pr-1">
                <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-[#F6C700]">
                  Escenario 3D
                </p>
                <p className="text-[11px] font-bold text-white truncate max-w-[175px]">
                  {scenarioMeta.label}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  resetCamTriggerRef.current += 1;
                }}
                title="Centrar cámara 3D (R)"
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
                  <span>{exploreMode ? 'Ver Menús' : 'Mundo 3D'}</span>
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => setHudCollapsed((v) => !v)}
            aria-label={hudCollapsed ? 'Mostrar control 3D' : 'Ocultar control 3D'}
            className="min-h-[30px] px-3 rounded-xl bg-[#041E42]/95 dark:bg-[#141E16]/95 border-2 border-[#F6C700]/70 text-[10px] font-extrabold text-[#F6C700] shadow-lg sf-arcade-btn"
          >
            {hudCollapsed ? 'Mundo 3D ▾' : 'Ocultar HUD 3D (H)'}
          </button>
        </div>
      )}
    </div>
  );
};
