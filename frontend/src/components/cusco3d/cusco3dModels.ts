import * as THREE from 'three';
import type { CuscoMaterialKit } from './cusco3dMaterials.ts';

export type Cusco3DScenarioId =
  | 'WELCOME'
  | 'HOME'
  | 'ALOJAMIENTO'
  | 'VUELOS'
  | 'COCHES'
  | 'ATRACCIONES'
  | 'TRASLADOS'
  | 'TAXI'
  | 'COMERCIOS'
  | 'MAPA_SKY'
  | 'NEGOCIO'
  | 'SOS'
  | 'SEGUIMIENTO'
  | 'ADMIN';

export type Cusco3DLandmarkAction =
  | 'CHASQUI'
  | 'ALOJAMIENTO'
  | 'VUELOS'
  | 'COCHES'
  | 'ATRACCIONES'
  | 'TRASLADOS'
  | 'TAXI'
  | 'COMERCIOS'
  | 'MAPA_SKY';

export interface ChasquiRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  leftLegPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  ringMesh: THREE.Mesh;
}

export interface PortalLandmarkEntry {
  id: Cusco3DLandmarkAction;
  label: string;
  subtitle: string;
  accentHex: string;
  group: THREE.Group;
  planetMesh: THREE.Mesh;
  ringMesh: THREE.Mesh;
  beaconMesh: THREE.Mesh;
  satellitePivot?: THREE.Group;
  orbitRadius: number;
  orbitAngle: number;
  orbitSpeed: number;
  baseY: number;
  bobAmplitude: number;
  bobPhase: number;
  spinSpeed: number;
  labelOffsetY: number;
}

export interface CosmicStarFieldResult {
  envGroup: THREE.Group;
  floatingMotes: THREE.InstancedMesh;
  moteBaseData: Array<{ x: number; y: number; z: number; phase: number; speed: number }>;
  starsMesh: THREE.InstancedMesh;
  astrolabeRings: THREE.Mesh[];
  sunOrb: THREE.Mesh;
}

export function groundHeightAt(_x: number, _z: number): number {
  return 0;
}

function addShadowDisc(
  parent: THREE.Group,
  mats: CuscoMaterialKit,
  geometries: THREE.BufferGeometry[],
  radius: number,
  y = 0.03
) {
  const geo = new THREE.PlaneGeometry(radius * 2, radius * 2);
  geometries.push(geo);
  const shadow = new THREE.Mesh(geo, mats.contactShadow);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = y;
  parent.add(shadow);
}

function registerHitProxy(
  parent: THREE.Group,
  action: Cusco3DLandmarkAction,
  label: string,
  subtitle: string,
  radius: number,
  centerY: number,
  geometries: THREE.BufferGeometry[],
  hitMeshes: THREE.Mesh[]
) {
  const geo = new THREE.SphereGeometry(radius, 12, 10);
  geometries.push(geo);
  const proxyMat = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const hit = new THREE.Mesh(geo, proxyMat);
  hit.position.y = centerY;
  hit.layers.set(1);
  hit.userData = { action, label, subtitle };
  parent.add(hit);
  hitMeshes.push(hit);
}

export function buildChasqui3D(
  mats: CuscoMaterialKit,
  geometries: THREE.BufferGeometry[],
  hitMeshes: THREE.Mesh[]
): ChasquiRig {
  const root = new THREE.Group();
  root.position.set(0, 0.22, 0);

  addShadowDisc(root, mats, geometries, 1.35, 0.03);

  // Sacred Inca Sun Astrolabe Ring beneath the cosmic Chasqui
  const ringGeo = new THREE.TorusGeometry(1.45, 0.075, 12, 48);
  geometries.push(ringGeo);
  const ringMesh = new THREE.Mesh(ringGeo, mats.goldMetal);
  ringMesh.rotation.x = Math.PI / 2;
  ringMesh.position.y = 0.06;
  root.add(ringMesh);

  const corePadGeo = new THREE.CylinderGeometry(1.38, 1.55, 0.24, 32);
  geometries.push(corePadGeo);
  const corePad = new THREE.Mesh(corePadGeo, mats.incaStone);
  corePad.position.y = -0.1;
  corePad.receiveShadow = true;
  root.add(corePad);

  const bodyGroup = new THREE.Group();
  bodyGroup.position.y = 0.92;
  root.add(bodyGroup);

  // 1. Torso Unku tunic
  const torsoGeo = new THREE.CylinderGeometry(0.32, 0.42, 0.92, 12);
  geometries.push(torsoGeo);
  const torso = new THREE.Mesh(torsoGeo, mats.imperialBlue);
  torso.position.y = 0.25;
  torso.castShadow = true;
  torso.receiveShadow = true;
  bodyGroup.add(torso);

  // 2. Gold Inca belt trim
  const beltGeo = new THREE.CylinderGeometry(0.425, 0.43, 0.16, 12);
  geometries.push(beltGeo);
  const belt = new THREE.Mesh(beltGeo, mats.goldMetal);
  belt.position.y = -0.1;
  belt.castShadow = true;
  bodyGroup.add(belt);

  // 3. Woven La Chuspa satchel + diagonal gold strap
  const chuspaGeo = new THREE.BoxGeometry(0.38, 0.42, 0.18);
  geometries.push(chuspaGeo);
  const chuspa = new THREE.Mesh(chuspaGeo, mats.chuspaWeave);
  chuspa.position.set(-0.36, -0.02, 0.18);
  chuspa.rotation.set(0.12, -0.35, 0.18);
  chuspa.castShadow = true;
  bodyGroup.add(chuspa);

  const strapGeo = new THREE.TorusGeometry(0.43, 0.038, 8, 22);
  geometries.push(strapGeo);
  const strap = new THREE.Mesh(strapGeo, mats.goldMetal);
  strap.position.set(-0.02, 0.24, 0.02);
  strap.rotation.set(0.25, 0.2, -0.62);
  bodyGroup.add(strap);

  // 4. Head + Hair + Imperial Llauto + Red/Gold Feathers
  const headGeo = new THREE.SphereGeometry(0.25, 16, 14);
  geometries.push(headGeo);
  const head = new THREE.Mesh(headGeo, mats.skinWarm);
  head.position.set(0, 0.94, 0.04);
  head.castShadow = true;
  bodyGroup.add(head);

  const hairGeo = new THREE.SphereGeometry(0.26, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.56);
  geometries.push(hairGeo);
  const hair = new THREE.Mesh(hairGeo, mats.hairObsidian);
  hair.position.set(0, 0.96, 0.01);
  hair.rotation.x = -0.18;
  bodyGroup.add(hair);

  const llautoGeo = new THREE.TorusGeometry(0.245, 0.036, 8, 20);
  geometries.push(llautoGeo);
  const llauto = new THREE.Mesh(llautoGeo, mats.goldMetal);
  llauto.position.set(0, 1.03, 0.04);
  llauto.rotation.x = Math.PI / 2;
  bodyGroup.add(llauto);

  const featherGeo = new THREE.ConeGeometry(0.05, 0.34, 6);
  geometries.push(featherGeo);
  const featherRed = new THREE.Mesh(featherGeo, mats.rubyAccent);
  featherRed.position.set(-0.07, 1.24, -0.01);
  featherRed.rotation.z = 0.22;
  bodyGroup.add(featherRed);

  const featherGold = new THREE.Mesh(featherGeo, mats.goldMetal);
  featherGold.position.set(0.07, 1.26, 0.02);
  featherGold.rotation.z = -0.18;
  bodyGroup.add(featherGold);

  // 5 & 6. Articulated Legs + Gold-trimmed Sandals
  const legGeo = new THREE.CapsuleGeometry(0.11, 0.42, 6, 8);
  const sandalGeo = new THREE.BoxGeometry(0.18, 0.09, 0.32);
  geometries.push(legGeo, sandalGeo);

  const leftLegPivot = new THREE.Group();
  leftLegPivot.position.set(-0.18, -0.22, 0);
  const leftLeg = new THREE.Mesh(legGeo, mats.skinWarm);
  leftLeg.position.y = -0.32;
  leftLeg.castShadow = true;
  const leftSandal = new THREE.Mesh(sandalGeo, mats.goldMetal);
  leftSandal.position.set(0, -0.62, 0.06);
  leftLegPivot.add(leftLeg, leftSandal);
  bodyGroup.add(leftLegPivot);

  const rightLegPivot = new THREE.Group();
  rightLegPivot.position.set(0.18, -0.22, 0);
  const rightLeg = new THREE.Mesh(legGeo, mats.skinWarm);
  rightLeg.position.y = -0.32;
  rightLeg.castShadow = true;
  const rightSandal = new THREE.Mesh(sandalGeo, mats.goldMetal);
  rightSandal.position.set(0, -0.62, 0.06);
  rightLegPivot.add(rightLeg, rightSandal);
  bodyGroup.add(rightLegPivot);

  // 7 & 8. Articulated Arms + Golden Pututu Horn
  const armGeo = new THREE.CapsuleGeometry(0.085, 0.36, 6, 8);
  const pututuGeo = new THREE.ConeGeometry(0.095, 0.28, 10);
  geometries.push(armGeo, pututuGeo);

  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-0.38, 0.56, 0);
  const leftArm = new THREE.Mesh(armGeo, mats.skinWarm);
  leftArm.position.y = -0.24;
  leftArm.castShadow = true;
  leftArmPivot.add(leftArm);
  bodyGroup.add(leftArmPivot);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.38, 0.56, 0);
  const rightArm = new THREE.Mesh(armGeo, mats.skinWarm);
  rightArm.position.y = -0.24;
  rightArm.castShadow = true;
  const pututu = new THREE.Mesh(pututuGeo, mats.goldMetal);
  pututu.position.set(0.06, -0.48, 0.15);
  pututu.rotation.set(Math.PI / 2.2, 0, -0.3);
  rightArmPivot.add(rightArm, pututu);
  bodyGroup.add(rightArmPivot);

  registerHitProxy(
    root,
    'CHASQUI',
    'Tu Chasqui · La Chuspa',
    'Pulsa para hablar o buscar al instante',
    1.65,
    1.1,
    geometries,
    hitMeshes
  );

  return {
    root,
    bodyGroup,
    leftLegPivot,
    rightLegPivot,
    leftArmPivot,
    rightArmPivot,
    ringMesh,
  };
}

export function buildCuscoValleyEnvironment(
  mats: CuscoMaterialKit,
  geometries: THREE.BufferGeometry[],
  _isDarkMode: boolean
): CosmicStarFieldResult {
  const envGroup = new THREE.Group();

  // 1. Sacred Inti Cosmic Astrolabe Rings at center
  const astrolabeRings: THREE.Mesh[] = [];
  const ringConfigs = [
    { r: 5.8, tube: 0.04, tiltX: Math.PI / 2, tiltZ: 0.08, mat: mats.orbitRingGold },
    { r: 8.4, tube: 0.045, tiltX: Math.PI / 2 + 0.12, tiltZ: -0.09, mat: mats.orbitRingGlow },
    { r: 10.6, tube: 0.05, tiltX: Math.PI / 2 - 0.1, tiltZ: 0.11, mat: mats.orbitRingGold },
  ];
  ringConfigs.forEach((cfg) => {
    const geo = new THREE.TorusGeometry(cfg.r, cfg.tube, 10, 96);
    geometries.push(geo);
    const mesh = new THREE.Mesh(geo, cfg.mat);
    mesh.rotation.set(cfg.tiltX, 0, cfg.tiltZ);
    mesh.position.y = 0.25;
    envGroup.add(mesh);
    astrolabeRings.push(mesh);
  });

  // 2. Radiant Golden Inti Star Sun glowing in deep cosmos behind the Chasqui
  const sunOrbGeo = new THREE.SphereGeometry(2.8, 28, 28);
  const sunHaloGeo = new THREE.TorusGeometry(3.75, 0.09, 10, 48);
  geometries.push(sunOrbGeo, sunHaloGeo);

  const sunOrb = new THREE.Mesh(sunOrbGeo, mats.goldMetal);
  sunOrb.position.set(14, 14, -38);
  const sunHalo = new THREE.Mesh(sunHaloGeo, mats.orbitRingGold);
  sunHalo.position.copy(sunOrb.position);
  sunHalo.rotation.set(0.6, 0.4, 0.2);
  envGroup.add(sunOrb, sunHalo);
  astrolabeRings.push(sunHalo);

  // 3. 360-degree Cosmic Starfield (InstancedMesh, zero GC)
  const starGeo = new THREE.OctahedronGeometry(0.11, 0);
  geometries.push(starGeo);
  const starCount = 320;
  const starsMesh = new THREE.InstancedMesh(starGeo, mats.starSparkle, starCount);
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

  for (let i = 0; i < starCount; i++) {
    // Deterministic Fibonacci sphere distribution across 360 deg sky
    const phi = Math.acos(1 - (2 * (i + 0.5)) / starCount);
    const theta = Math.PI * (1 + Math.sqrt(5)) * i;
    const dist = 36 + (i % 7) * 6.5;
    dummy.position.set(
      dist * Math.sin(phi) * Math.cos(theta),
      dist * Math.cos(phi),
      dist * Math.sin(phi) * Math.sin(theta)
    );
    const s = 0.55 + ((i * 29) % 45) / 35;
    dummy.scale.setScalar(s);
    dummy.rotation.set(i * 0.4, i * 0.7, 0);
    dummy.updateMatrix();
    starsMesh.setMatrixAt(i, dummy.matrix);

    if (i % 5 === 0) tint.setHex(0xf6c700);
    else if (i % 4 === 0) tint.setHex(0x93c5fd);
    else tint.setHex(0xfaf7f0);
    starsMesh.setColorAt(i, tint);
  }
  starsMesh.instanceMatrix.needsUpdate = true;
  if (starsMesh.instanceColor) starsMesh.instanceColor.needsUpdate = true;
  starsMesh.computeBoundingSphere();
  starsMesh.frustumCulled = false;
  envGroup.add(starsMesh);

  // 4. Instanced Golden Inti Stardust Motes floating near the planetary orbits
  const moteGeo = new THREE.OctahedronGeometry(0.09, 0);
  geometries.push(moteGeo);
  const moteCount = 56;
  const floatingMotes = new THREE.InstancedMesh(moteGeo, mats.goldMetal, moteCount);
  const moteBaseData: Array<{ x: number; y: number; z: number; phase: number; speed: number }> = [];
  for (let i = 0; i < moteCount; i++) {
    const ang = (i / moteCount) * Math.PI * 2;
    const rad = 3.2 + (i % 8) * 1.4;
    const bx = Math.cos(ang) * rad;
    const bz = Math.sin(ang) * rad;
    const by = -1.6 + (i % 7) * 0.95;
    moteBaseData.push({
      x: bx,
      y: by,
      z: bz,
      phase: i * 0.55,
      speed: 0.65 + (i % 4) * 0.25,
    });
    dummy.position.set(bx, by, bz);
    dummy.scale.setScalar(0.75);
    dummy.updateMatrix();
    floatingMotes.setMatrixAt(i, dummy.matrix);
  }
  floatingMotes.instanceMatrix.needsUpdate = true;
  floatingMotes.frustumCulled = false;
  envGroup.add(floatingMotes);

  return { envGroup, floatingMotes, moteBaseData, starsMesh, astrolabeRings, sunOrb };
}

export function buildPortalLandmarks(
  mats: CuscoMaterialKit,
  geometries: THREE.BufferGeometry[],
  hitMeshes: THREE.Mesh[]
): PortalLandmarkEntry[] {
  const entries: PortalLandmarkEntry[] = [];

  const beaconGeo = new THREE.OctahedronGeometry(0.18, 0);
  geometries.push(beaconGeo);

  const createPlanetShell = (
    id: Cusco3DLandmarkAction,
    label: string,
    subtitle: string,
    accentHex: string,
    planetRadius: number,
    planetMat: THREE.Material,
    ringRadius: number,
    ringMat: THREE.Material,
    orbitRadius: number,
    orbitAngle: number,
    baseY: number,
    orbitSpeed: number,
    bobPhase: number,
    spinSpeed: number,
    buildSatellite?: (group: THREE.Group, satPivot: THREE.Group) => void
  ) => {
    const group = new THREE.Group();
    const x = Math.cos(orbitAngle) * orbitRadius;
    const z = Math.sin(orbitAngle) * orbitRadius;
    group.position.set(x, baseY, z);

    // 1. Primary 3D Planet Sphere
    const sphereGeo = new THREE.SphereGeometry(planetRadius, 28, 22);
    geometries.push(sphereGeo);
    const planetMesh = new THREE.Mesh(sphereGeo, planetMat);
    planetMesh.castShadow = true;
    planetMesh.receiveShadow = true;
    group.add(planetMesh);

    // 2. Tilted Planetary Ring
    const ringGeo = new THREE.TorusGeometry(ringRadius, 0.055, 10, 40);
    geometries.push(ringGeo);
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.rotation.set(Math.PI / 2.35, 0.25, -0.2);
    group.add(ringMesh);

    // 3. Orbiting Moon / Category Satellite Craft
    const satPivot = new THREE.Group();
    if (buildSatellite) {
      buildSatellite(group, satPivot);
    }
    group.add(satPivot);

    // 4. Floating Golden/Emerald Diamond Beacon above planet
    const beaconMesh = new THREE.Mesh(beaconGeo, mats.goldMetal);
    beaconMesh.position.set(0, planetRadius + 0.52, 0);
    group.add(beaconMesh);

    // 5. Generous invisible raycast hit proxy on Layer 1 for easy touch/click
    registerHitProxy(
      group,
      id,
      label,
      subtitle,
      Math.max(planetRadius * 1.65, 1.85),
      0,
      geometries,
      hitMeshes
    );

    entries.push({
      id,
      label,
      subtitle,
      accentHex,
      group,
      planetMesh,
      ringMesh,
      beaconMesh,
      satellitePivot: satPivot,
      orbitRadius,
      orbitAngle,
      orbitSpeed,
      baseY,
      bobAmplitude: 0.24,
      bobPhase,
      spinSpeed,
      labelOffsetY: planetRadius + 0.72,
    });
  };

  // 1. ALOJAMIENTO (Warm Terracotta & Gold Boutique Planet)
  createPlanetShell(
    'ALOJAMIENTO',
    'Alojamiento',
    'Hoteles & Booking Cusco',
    '#F6C700',
    0.96,
    mats.planetAlojamiento,
    1.45,
    mats.goldMetal,
    6.4,
    -2.55,
    2.1,
    0.055,
    0.4,
    0.35,
    (_group, sat) => {
      const hotelGeo = new THREE.BoxGeometry(0.42, 0.34, 0.34);
      const roofGeo = new THREE.ConeGeometry(0.34, 0.24, 4);
      geometries.push(hotelGeo, roofGeo);
      const h = new THREE.Mesh(hotelGeo, mats.stuccoWall);
      h.position.set(1.48, 0.2, 0);
      const r = new THREE.Mesh(roofGeo, mats.terracotta);
      r.position.set(1.48, 0.48, 0);
      r.rotation.y = Math.PI / 4;
      sat.add(h, r);
    }
  );

  // 2. VUELOS (Azure Flight Planet with Orbiting 3D Jetliner)
  createPlanetShell(
    'VUELOS',
    'Vuelos',
    'Rutas LIM ↔ CUZ',
    '#60A5FA',
    0.92,
    mats.planetVuelos,
    1.42,
    mats.chromeTrim,
    6.8,
    -1.65,
    3.0,
    0.06,
    1.1,
    0.45,
    (_group, sat) => {
      const fuseGeo = new THREE.CapsuleGeometry(0.1, 0.5, 4, 8);
      const wingGeo = new THREE.BoxGeometry(0.85, 0.04, 0.18);
      geometries.push(fuseGeo, wingGeo);
      const fuse = new THREE.Mesh(fuseGeo, mats.stuccoWall);
      fuse.rotation.x = Math.PI / 2;
      fuse.position.set(1.45, 0.32, 0);
      const wing = new THREE.Mesh(wingGeo, mats.goldMetal);
      wing.position.set(1.45, 0.32, 0);
      sat.add(fuse, wing);
    }
  );

  // 3. ATRACCIONES (Jade Machu Picchu Planet with Miniature Mountain + Vistadome Train)
  createPlanetShell(
    'ATRACCIONES',
    'Atracciones',
    'Machu Picchu & Paquetes',
    '#4ADE80',
    1.04,
    mats.planetAtracciones,
    1.56,
    mats.goldMetal,
    7.2,
    -0.85,
    1.45,
    0.05,
    2.0,
    0.32,
    (group, sat) => {
      const peakGeo = new THREE.ConeGeometry(0.45, 0.85, 6);
      const trainGeo = new THREE.BoxGeometry(0.46, 0.18, 0.22);
      geometries.push(peakGeo, trainGeo);
      const peak = new THREE.Mesh(peakGeo, mats.incaStone);
      peak.position.set(0, 1.15, 0);
      group.add(peak);
      const train = new THREE.Mesh(trainGeo, mats.imperialBlue);
      train.position.set(1.56, 0.08, 0);
      sat.add(train);
    }
  );

  // 4. COCHES (Titanium & Cobalt Planet with Orbiting 4x4 Rover)
  createPlanetShell(
    'COCHES',
    'Alquiler coches',
    '4x4, SUV & Aeropuerto CUZ',
    '#38BDF8',
    0.88,
    mats.planetCoches,
    1.34,
    mats.chromeTrim,
    6.9,
    0.05,
    2.65,
    0.062,
    2.8,
    0.4,
    (_group, sat) => {
      const bodyGeo = new THREE.BoxGeometry(0.38, 0.2, 0.56);
      const roofGeo = new THREE.BoxGeometry(0.32, 0.14, 0.32);
      geometries.push(bodyGeo, roofGeo);
      const body = new THREE.Mesh(bodyGeo, mats.goldMetal);
      body.position.set(1.36, 0.12, 0);
      const roof = new THREE.Mesh(roofGeo, mats.glassCanopy);
      roof.position.set(1.36, 0.28, -0.04);
      sat.add(body, roof);
    }
  );

  // 5. TRASLADOS (Emerald-Teal Planet with Orbiting VIP Sprinter Van)
  createPlanetShell(
    'TRASLADOS',
    'Traslados',
    'Sprinter, Van & Shuttle VIP',
    '#2DD4BF',
    0.9,
    mats.planetTraslados,
    1.38,
    mats.goldMetal,
    8.2,
    0.88,
    0.75,
    0.048,
    3.5,
    0.38,
    (_group, sat) => {
      const vanGeo = new THREE.BoxGeometry(0.34, 0.26, 0.62);
      geometries.push(vanGeo);
      const van = new THREE.Mesh(vanGeo, mats.stuccoWall);
      van.position.set(1.4, 0.14, 0);
      sat.add(van);
    }
  );

  // 6. PEDIR TAXI (Radiant Solar Gold Planet with Pulsing Taxi Satellite)
  createPlanetShell(
    'TAXI',
    'Pedir Taxi',
    'Unidades GPS & Sky View',
    '#FACC15',
    0.96,
    mats.planetTaxi,
    1.46,
    mats.goldMetal,
    6.1,
    1.62,
    -0.55,
    0.065,
    4.2,
    0.5,
    (_group, sat) => {
      const taxiGeo = new THREE.BoxGeometry(0.34, 0.2, 0.54);
      const signGeo = new THREE.BoxGeometry(0.2, 0.1, 0.14);
      geometries.push(taxiGeo, signGeo);
      const taxi = new THREE.Mesh(taxiGeo, mats.goldMetal);
      taxi.position.set(1.46, 0.08, 0);
      const sign = new THREE.Mesh(signGeo, mats.rubyAccent);
      sign.position.set(1.46, 0.22, 0);
      sat.add(taxi, sign);
    }
  );

  // 7. COMERCIOS (Woven La Chuspa Planet with Market Satellite)
  createPlanetShell(
    'COMERCIOS',
    'Comercios',
    'Flipcards, Gastro & Boticas',
    '#FB7185',
    0.92,
    mats.planetComercios,
    1.42,
    mats.rubyAccent,
    6.7,
    2.45,
    0.65,
    0.054,
    5.0,
    0.36,
    (_group, sat) => {
      const stallGeo = new THREE.ConeGeometry(0.3, 0.26, 4);
      geometries.push(stallGeo);
      const stall = new THREE.Mesh(stallGeo, mats.chuspaWeave);
      stall.position.set(1.42, 0.18, 0);
      sat.add(stall);
    }
  );

  // 8. GOOGLE EARTH SKY VIEW (Photorealistic Spinning Earth Globe Planet!)
  createPlanetShell(
    'MAPA_SKY',
    'Google Earth Cusco',
    'Vuela y gira hacia negocios 3D',
    '#34D399',
    1.15,
    mats.earthGlobe,
    1.66,
    mats.cobaltBeacon,
    8.9,
    -3.1,
    -0.35,
    0.044,
    5.7,
    0.6,
    (_group, sat) => {
      const satGeo = new THREE.OctahedronGeometry(0.18, 0);
      geometries.push(satGeo);
      const orbiter = new THREE.Mesh(satGeo, mats.goldMetal);
      orbiter.position.set(1.66, 0.25, 0);
      sat.add(orbiter);
    }
  );

  return entries;
}
