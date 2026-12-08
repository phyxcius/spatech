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
  | 'TAXI'
  | 'COMERCIOS';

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
  group: THREE.Group;
  beaconMesh: THREE.Mesh;
  animatedSub?: THREE.Object3D;
  wheels?: THREE.Object3D[];
}

export interface CuscoWorldResult {
  worldGroup: THREE.Group;
  chasqui: ChasquiRig;
  landmarks: PortalLandmarkEntry[];
  floatingMotes: THREE.InstancedMesh;
  moteBaseData: Array<{ x: number; y: number; z: number; phase: number; speed: number }>;
  disposables: THREE.BufferGeometry[];
  hitMeshes: THREE.Mesh[];
}

/**
 * Deterministic heightfield for the Cusco citadel & surrounding Apus mountains.
 * Central plaza (radius <= 12.5) stays grounded flush at y = 0.
 */
export function groundHeightAt(x: number, z: number): number {
  const r = Math.hypot(x, z);
  if (r <= 12.8) {
    return 0;
  }
  const t = r - 12.8;
  const ridge =
    Math.sin(x * 0.17 + z * 0.11) * 1.45 +
    Math.cos(z * 0.21 - x * 0.13) * 1.1 +
    Math.sin(r * 0.26) * 0.7;
  const rise = Math.pow(Math.max(0, t), 1.24) * 0.24;
  return Math.max(0, rise + ridge * Math.min(1, t / 7));
}

function addShadowDisc(
  parent: THREE.Group,
  mats: CuscoMaterialKit,
  geometries: THREE.BufferGeometry[],
  radius: number,
  y = 0.025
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
  height: number,
  geometries: THREE.BufferGeometry[],
  hitMeshes: THREE.Mesh[]
) {
  const geo = new THREE.CylinderGeometry(radius, radius, height, 10);
  geometries.push(geo);
  const proxyMat = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const hit = new THREE.Mesh(geo, proxyMat);
  hit.position.y = height / 2;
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
  root.position.set(0, 0, 0.4);

  addShadowDisc(root, mats, geometries, 1.15, 0.03);

  // Imperial Golden Compass Ring beneath Chasqui
  const ringGeo = new THREE.TorusGeometry(1.12, 0.055, 10, 36);
  geometries.push(ringGeo);
  const ringMesh = new THREE.Mesh(ringGeo, mats.goldMetal);
  ringMesh.rotation.x = Math.PI / 2;
  ringMesh.position.y = 0.055;
  root.add(ringMesh);

  const bodyGroup = new THREE.Group();
  bodyGroup.position.y = 0.92;
  root.add(bodyGroup);

  // 1. Torso Unku tunic (beveled ExtrudeGeometry / tapered cylinder)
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
    'Tu Chasqui del Cusco',
    'Pulsa para hablar o buscar al instante',
    1.25,
    2.6,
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
  isDarkMode: boolean
): {
  envGroup: THREE.Group;
  floatingMotes: THREE.InstancedMesh;
  moteBaseData: Array<{ x: number; y: number; z: number; phase: number; speed: number }>;
  sunOrb: THREE.Mesh;
} {
  const envGroup = new THREE.Group();

  // 1. Displaced Cusco Valley Terrain (extends well past horizon fog)
  const terrainGeo = new THREE.PlaneGeometry(140, 140, 84, 84);
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);
  const cPlaza = new THREE.Color(isDarkMode ? 0x26382b : 0x739863);
  const cSlope = new THREE.Color(isDarkMode ? 0x1c2b21 : 0x55774b);
  const cPeak = new THREE.Color(isDarkMode ? 0x2b3640 : 0x7b786d);
  const cSnow = new THREE.Color(isDarkMode ? 0x708294 : 0xf4f1ea);
  const tempColor = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = groundHeightAt(x, z);
    posAttr.setY(i, y);

    if (y < 0.4) {
      tempColor.copy(cPlaza);
    } else if (y < 4.5) {
      tempColor.copy(cPlaza).lerp(cSlope, Math.min(1, y / 4.5));
    } else if (y < 11) {
      tempColor.copy(cSlope).lerp(cPeak, (y - 4.5) / 6.5);
    } else {
      tempColor.copy(cPeak).lerp(cSnow, Math.min(1, (y - 11) / 7));
    }
    colors[i * 3] = tempColor.r;
    colors[i * 3 + 1] = tempColor.g;
    colors[i * 3 + 2] = tempColor.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();
  geometries.push(terrainGeo);

  const terrainMesh = new THREE.Mesh(terrainGeo, mats.andeanGrass);
  terrainMesh.receiveShadow = true;
  envGroup.add(terrainMesh);

  // 2. Central Cusco Stone Plaza Medallion (stepped levels, >= 0.02 Y offset to avoid z-fighting)
  const plazaBaseGeo = new THREE.CylinderGeometry(11.6, 12.2, 0.14, 36);
  const plazaInnerGeo = new THREE.CylinderGeometry(5.6, 5.9, 0.08, 32);
  const plazaGoldRingGeo = new THREE.TorusGeometry(5.85, 0.09, 10, 48);
  geometries.push(plazaBaseGeo, plazaInnerGeo, plazaGoldRingGeo);

  const plazaBase = new THREE.Mesh(plazaBaseGeo, mats.plazaCobble);
  plazaBase.position.y = -0.02;
  plazaBase.receiveShadow = true;
  envGroup.add(plazaBase);

  const plazaInner = new THREE.Mesh(plazaInnerGeo, mats.incaStone);
  plazaInner.position.y = 0.03;
  plazaInner.receiveShadow = true;
  envGroup.add(plazaInner);

  const plazaGoldRing = new THREE.Mesh(plazaGoldRingGeo, mats.goldMetal);
  plazaGoldRing.rotation.x = Math.PI / 2;
  plazaGoldRing.position.y = 0.085;
  envGroup.add(plazaGoldRing);

  // 3. Stepped Inca Agricultural Terraces (Andenes) framing back-left & back-right
  const terraceGeo = new THREE.CylinderGeometry(16, 16.5, 0.75, 24, 1, false, Math.PI * 0.72, Math.PI * 1.56);
  const terraceGeo2 = new THREE.CylinderGeometry(20, 20.6, 1.35, 28, 1, false, Math.PI * 0.78, Math.PI * 1.44);
  geometries.push(terraceGeo, terraceGeo2);

  const terrace1 = new THREE.Mesh(terraceGeo, mats.incaStone);
  terrace1.position.y = 0.35;
  terrace1.receiveShadow = true;
  terrace1.castShadow = true;
  envGroup.add(terrace1);

  const terrace2 = new THREE.Mesh(terraceGeo2, mats.incaStone);
  terrace2.position.y = 0.65;
  terrace2.receiveShadow = true;
  envGroup.add(terrace2);

  // 4. Inti Sun Gate Stone Pillars in background North
  const pillarGeo = new THREE.BoxGeometry(0.95, 3.6, 0.95);
  const lintelGeo = new THREE.BoxGeometry(4.4, 0.85, 1.15);
  const sunDiscGeo = new THREE.CylinderGeometry(0.65, 0.65, 0.16, 20);
  geometries.push(pillarGeo, lintelGeo, sunDiscGeo);

  const gateGroup = new THREE.Group();
  gateGroup.position.set(0, 0, -10.5);
  const leftPillar = new THREE.Mesh(pillarGeo, mats.incaStone);
  leftPillar.position.set(-1.55, 1.8, 0);
  leftPillar.castShadow = true;
  const rightPillar = new THREE.Mesh(pillarGeo, mats.incaStone);
  rightPillar.position.set(1.55, 1.8, 0);
  rightPillar.castShadow = true;
  const lintel = new THREE.Mesh(lintelGeo, mats.incaStone);
  lintel.position.set(0, 3.85, 0);
  lintel.castShadow = true;
  const sunSeal = new THREE.Mesh(sunDiscGeo, mats.goldMetal);
  sunSeal.rotation.x = Math.PI / 2;
  sunSeal.position.set(0, 3.85, 0.56);
  gateGroup.add(leftPillar, rightPillar, lintel, sunSeal);
  envGroup.add(gateGroup);

  // 5. Inti Sun / Moonlight Orb high on horizon
  const sunOrbGeo = new THREE.SphereGeometry(2.6, 24, 24);
  geometries.push(sunOrbGeo);
  const sunOrb = new THREE.Mesh(sunOrbGeo, mats.goldMetal);
  sunOrb.position.set(16, 17, -34);
  envGroup.add(sunOrb);

  // 6. InstancedMesh Andean Rocks & Trees around perimeter
  const rockGeo = new THREE.DodecahedronGeometry(0.65, 0);
  const trunkGeo = new THREE.CylinderGeometry(0.12, 0.18, 1.1, 7);
  const canopyGeo = new THREE.ConeGeometry(0.85, 1.65, 7);
  geometries.push(rockGeo, trunkGeo, canopyGeo);

  const rockCount = 46;
  const rocksMesh = new THREE.InstancedMesh(rockGeo, mats.stoneDark, rockCount);
  rocksMesh.castShadow = true;
  rocksMesh.receiveShadow = true;
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

  for (let i = 0; i < rockCount; i++) {
    const angle = (i / rockCount) * Math.PI * 2 + (i % 3) * 0.21;
    const dist = 13.5 + (i % 5) * 3.4;
    const x = Math.cos(angle) * dist;
    const z = Math.sin(angle) * dist;
    const y = groundHeightAt(x, z);
    const s = 0.72 + ((i * 37) % 30) / 100;
    dummy.position.set(x, y + s * 0.25, z);
    dummy.rotation.set((i % 4) * 0.3, angle, (i % 5) * 0.2);
    dummy.scale.set(s * 1.15, s * 0.8, s);
    dummy.updateMatrix();
    rocksMesh.setMatrixAt(i, dummy.matrix);
    const lum = 0.75 + ((i * 19) % 35) / 100;
    tint.setRGB(lum, lum * 0.96, lum * 0.9);
    rocksMesh.setColorAt(i, tint);
  }
  rocksMesh.instanceMatrix.needsUpdate = true;
  if (rocksMesh.instanceColor) rocksMesh.instanceColor.needsUpdate = true;
  rocksMesh.computeBoundingSphere();
  envGroup.add(rocksMesh);

  const treeCount = 32;
  const trunksMesh = new THREE.InstancedMesh(trunkGeo, mats.timberWarm, treeCount);
  const canopiesMesh = new THREE.InstancedMesh(canopyGeo, mats.andeanGrass, treeCount);
  trunksMesh.castShadow = true;
  canopiesMesh.castShadow = true;

  for (let i = 0; i < treeCount; i++) {
    const angle = (i / treeCount) * Math.PI * 2 + 0.14;
    const dist = 14.8 + (i % 4) * 2.8;
    const x = Math.cos(angle) * dist;
    const z = Math.sin(angle) * dist;
    const y = groundHeightAt(x, z);
    const s = 0.85 + ((i * 23) % 30) / 100;

    dummy.position.set(x, y + 0.55 * s, z);
    dummy.rotation.set(0, angle, 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    trunksMesh.setMatrixAt(i, dummy.matrix);

    dummy.position.set(x, y + 1.55 * s, z);
    dummy.updateMatrix();
    canopiesMesh.setMatrixAt(i, dummy.matrix);

    const gShift = 0.8 + ((i * 17) % 35) / 100;
    tint.setRGB(0.45 * gShift, 0.72 * gShift, 0.42 * gShift);
    canopiesMesh.setColorAt(i, tint);
  }
  trunksMesh.instanceMatrix.needsUpdate = true;
  canopiesMesh.instanceMatrix.needsUpdate = true;
  if (canopiesMesh.instanceColor) canopiesMesh.instanceColor.needsUpdate = true;
  trunksMesh.computeBoundingSphere();
  canopiesMesh.computeBoundingSphere();
  envGroup.add(trunksMesh, canopiesMesh);

  // 7. Instanced Golden Sun Motes floating across valley
  const moteGeo = new THREE.OctahedronGeometry(0.11, 0);
  geometries.push(moteGeo);
  const moteCount = 42;
  const floatingMotes = new THREE.InstancedMesh(moteGeo, mats.goldMetal, moteCount);
  const moteBaseData: Array<{ x: number; y: number; z: number; phase: number; speed: number }> = [];
  for (let i = 0; i < moteCount; i++) {
    const ang = (i / moteCount) * Math.PI * 2;
    const rad = 3.5 + (i % 7) * 2.1;
    const bx = Math.cos(ang) * rad;
    const bz = Math.sin(ang) * rad;
    const by = 1.6 + (i % 5) * 0.9;
    moteBaseData.push({
      x: bx,
      y: by,
      z: bz,
      phase: i * 0.65,
      speed: 0.7 + (i % 4) * 0.25,
    });
    dummy.position.set(bx, by, bz);
    dummy.scale.setScalar(0.8);
    dummy.updateMatrix();
    floatingMotes.setMatrixAt(i, dummy.matrix);
  }
  floatingMotes.instanceMatrix.needsUpdate = true;
  floatingMotes.frustumCulled = false;
  envGroup.add(floatingMotes);

  return { envGroup, floatingMotes, moteBaseData, sunOrb };
}

export function buildPortalLandmarks(
  mats: CuscoMaterialKit,
  geometries: THREE.BufferGeometry[],
  hitMeshes: THREE.Mesh[]
): PortalLandmarkEntry[] {
  const entries: PortalLandmarkEntry[] = [];

  // Shared pedestal geometry
  const padGeo = new THREE.CylinderGeometry(1.75, 1.95, 0.22, 24);
  const trimGeo = new THREE.TorusGeometry(1.75, 0.055, 8, 28);
  const beaconGeo = new THREE.OctahedronGeometry(0.26, 0);
  geometries.push(padGeo, trimGeo, beaconGeo);

  const makePedestal = (x: number, z: number) => {
    const group = new THREE.Group();
    const y = groundHeightAt(x, z);
    group.position.set(x, y, z);
    addShadowDisc(group, mats, geometries, 2.05, 0.02);

    const pad = new THREE.Mesh(padGeo, mats.incaStone);
    pad.position.y = 0.11;
    pad.receiveShadow = true;
    pad.castShadow = true;

    const trim = new THREE.Mesh(trimGeo, mats.goldMetal);
    trim.rotation.x = Math.PI / 2;
    trim.position.y = 0.22;
    group.add(pad, trim);
    return group;
  };

  // 1. ALOJAMIENTO: Colonial Cusco Boutique Casona Hotel (West-North)
  {
    const group = makePedestal(-6.8, -3.2);
    group.rotation.y = 0.52;
    const baseGeo = new THREE.BoxGeometry(2.3, 0.8, 1.65);
    const upperGeo = new THREE.BoxGeometry(2.1, 0.85, 1.5);
    const roofGeo = new THREE.ConeGeometry(1.68, 0.72, 4);
    const balconyGeo = new THREE.BoxGeometry(2.26, 0.14, 0.34);
    const winGeo = new THREE.BoxGeometry(0.32, 0.42, 0.08);
    geometries.push(baseGeo, upperGeo, roofGeo, balconyGeo, winGeo);

    const base = new THREE.Mesh(baseGeo, mats.incaStone);
    base.position.y = 0.62;
    base.castShadow = true;
    const upper = new THREE.Mesh(upperGeo, mats.stuccoWall);
    upper.position.y = 1.44;
    upper.castShadow = true;
    const roof = new THREE.Mesh(roofGeo, mats.terracotta);
    roof.position.y = 2.22;
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    const balcony = new THREE.Mesh(balconyGeo, mats.timberWarm);
    balcony.position.set(0, 1.06, 0.82);

    [-0.55, 0, 0.55].forEach((wx) => {
      const w = new THREE.Mesh(winGeo, mats.warmWindow);
      w.position.set(wx, 1.48, 0.76);
      group.add(w);
    });

    const beacon = new THREE.Mesh(beaconGeo, mats.emeraldBeacon);
    beacon.position.set(0, 2.95, 0);

    group.add(base, upper, roof, balcony, beacon);
    registerHitProxy(
      group,
      'ALOJAMIENTO',
      'Alojamiento · Hoteles Cusco',
      'Casonas, habitaciones y tarifa Booking',
      1.95,
      3.2,
      geometries,
      hitMeshes
    );
    entries.push({
      id: 'ALOJAMIENTO',
      label: 'Alojamiento',
      subtitle: 'Hoteles Cusco & Valle Sagrado',
      group,
      beaconMesh: beacon,
    });
  }

  // 2. VUELOS: Cusco Jetliner over Illuminated Runway Pad (North-East)
  {
    const group = makePedestal(6.8, -3.4);
    group.rotation.y = -0.58;

    const planeRig = new THREE.Group();
    planeRig.position.y = 1.75;
    const fuseGeo = new THREE.CapsuleGeometry(0.24, 1.45, 6, 12);
    const wingGeo = new THREE.BoxGeometry(2.45, 0.06, 0.48);
    const tailGeo = new THREE.BoxGeometry(0.08, 0.48, 0.36);
    const engGeo = new THREE.CylinderGeometry(0.1, 0.11, 0.4, 10);
    geometries.push(fuseGeo, wingGeo, tailGeo, engGeo);

    const fuse = new THREE.Mesh(fuseGeo, mats.stuccoWall);
    fuse.rotation.x = Math.PI / 2;
    fuse.castShadow = true;
    const wing = new THREE.Mesh(wingGeo, mats.imperialBlue);
    wing.position.set(0, -0.04, 0.05);
    wing.castShadow = true;
    const tail = new THREE.Mesh(tailGeo, mats.goldMetal);
    tail.position.set(0, 0.32, -0.68);
    const engL = new THREE.Mesh(engGeo, mats.chromeTrim);
    engL.rotation.x = Math.PI / 2;
    engL.position.set(-0.62, -0.14, 0.12);
    const engR = new THREE.Mesh(engGeo, mats.chromeTrim);
    engR.rotation.x = Math.PI / 2;
    engR.position.set(0.62, -0.14, 0.12);

    planeRig.add(fuse, wing, tail, engL, engR);

    const beacon = new THREE.Mesh(beaconGeo, mats.cobaltBeacon);
    beacon.position.set(0, 2.75, 0);

    group.add(planeRig, beacon);
    registerHitProxy(
      group,
      'VUELOS',
      'Vuelos LIM ↔ CUZ',
      'Comparador de vuelos y asientos',
      1.95,
      3.1,
      geometries,
      hitMeshes
    );
    entries.push({
      id: 'VUELOS',
      label: 'Vuelos',
      subtitle: 'Aeropuerto CUZ · LIM ↔ CUZ',
      group,
      beaconMesh: beacon,
      animatedSub: planeRig,
    });
  }

  // 3. ATRACCIONES: Huayna Picchu Citadel + Vistadome Train (North Center)
  {
    const group = makePedestal(0, -6.9);
    const peakGeo = new THREE.ConeGeometry(1.15, 2.15, 7);
    const templeGeo = new THREE.BoxGeometry(0.85, 0.55, 0.65);
    const trainBodyGeo = new THREE.BoxGeometry(0.95, 0.36, 0.42);
    const trainRoofGeo = new THREE.BoxGeometry(0.88, 0.1, 0.36);
    geometries.push(peakGeo, templeGeo, trainBodyGeo, trainRoofGeo);

    const peak = new THREE.Mesh(peakGeo, mats.incaStone);
    peak.position.set(-0.22, 1.25, -0.2);
    peak.castShadow = true;
    const temple = new THREE.Mesh(templeGeo, mats.stuccoWall);
    temple.position.set(0.55, 0.5, 0.35);
    temple.castShadow = true;

    const trainRig = new THREE.Group();
    trainRig.position.set(0.2, 0.42, 0.95);
    const trainBody = new THREE.Mesh(trainBodyGeo, mats.imperialBlue);
    const trainRoof = new THREE.Mesh(trainRoofGeo, mats.goldMetal);
    trainRoof.position.y = 0.22;
    trainRig.add(trainBody, trainRoof);

    const beacon = new THREE.Mesh(beaconGeo, mats.emeraldBeacon);
    beacon.position.set(-0.22, 2.75, -0.2);

    group.add(peak, temple, trainRig, beacon);
    registerHitProxy(
      group,
      'ATRACCIONES',
      'Atracciones & Machu Picchu',
      'Tours, trenes y paquetes a medida',
      2.0,
      3.1,
      geometries,
      hitMeshes
    );
    entries.push({
      id: 'ATRACCIONES',
      label: 'Atracciones',
      subtitle: 'Machu Picchu & Paquetes',
      group,
      beaconMesh: beacon,
      animatedSub: trainRig,
    });
  }

  // 4. COCHES: 4x4 Andean Expedition SUV (West-South)
  {
    const group = makePedestal(-6.9, 3.3);
    group.rotation.y = 1.05;
    const chassisGeo = new THREE.BoxGeometry(1.15, 0.48, 2.1);
    const cabinGeo = new THREE.BoxGeometry(1.02, 0.44, 1.12);
    const wheelGeo = new THREE.CylinderGeometry(0.26, 0.26, 0.18, 12);
    const rackGeo = new THREE.BoxGeometry(0.86, 0.1, 0.85);
    geometries.push(chassisGeo, cabinGeo, wheelGeo, rackGeo);

    const chassis = new THREE.Mesh(chassisGeo, mats.imperialBlue);
    chassis.position.y = 0.56;
    chassis.castShadow = true;
    const cabin = new THREE.Mesh(cabinGeo, mats.glassCanopy);
    cabin.position.set(0, 0.96, -0.12);
    const rack = new THREE.Mesh(rackGeo, mats.goldMetal);
    rack.position.set(0, 1.24, -0.15);

    const wheels: THREE.Object3D[] = [];
    [
      [-0.6, 0.44, 0.65],
      [0.6, 0.44, 0.65],
      [-0.6, 0.44, -0.65],
      [0.6, 0.44, -0.65],
    ].forEach(([wx, wy, wz]) => {
      const w = new THREE.Mesh(wheelGeo, mats.tireRubber);
      w.rotation.z = Math.PI / 2;
      w.position.set(wx, wy, wz);
      w.castShadow = true;
      group.add(w);
      wheels.push(w);
    });

    const beacon = new THREE.Mesh(beaconGeo, mats.cobaltBeacon);
    beacon.position.set(0, 2.05, 0);
    group.add(chassis, cabin, rack, beacon);

    registerHitProxy(
      group,
      'COCHES',
      'Alquiler de coches · 4x4',
      'SUVs, vans y pickups en Cusco',
      1.95,
      2.5,
      geometries,
      hitMeshes
    );
    entries.push({
      id: 'COCHES',
      label: 'Alquiler coches',
      subtitle: '4x4 & SUVs Aeropuerto',
      group,
      beaconMesh: beacon,
      wheels,
    });
  }

  // 5. TAXI: Imperial Cusco Taxi & Sprinter Hub (South-East)
  {
    const group = makePedestal(6.9, 3.3);
    group.rotation.y = -1.05;

    const vanBodyGeo = new THREE.BoxGeometry(1.18, 0.65, 2.2);
    const cabGlassGeo = new THREE.BoxGeometry(1.08, 0.34, 1.35);
    const taxiSignGeo = new THREE.BoxGeometry(0.56, 0.22, 0.28);
    const wheelGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.16, 12);
    geometries.push(vanBodyGeo, cabGlassGeo, taxiSignGeo, wheelGeo);

    const vanBody = new THREE.Mesh(vanBodyGeo, mats.goldMetal);
    vanBody.position.y = 0.65;
    vanBody.castShadow = true;
    const cabGlass = new THREE.Mesh(cabGlassGeo, mats.imperialBlue);
    cabGlass.position.set(0, 1.12, -0.1);
    const sign = new THREE.Mesh(taxiSignGeo, mats.rubyAccent);
    sign.position.set(0, 1.4, 0.15);

    const wheels: THREE.Object3D[] = [];
    [
      [-0.6, 0.42, 0.72],
      [0.6, 0.42, 0.72],
      [-0.6, 0.42, -0.72],
      [0.6, 0.42, -0.72],
    ].forEach(([wx, wy, wz]) => {
      const w = new THREE.Mesh(wheelGeo, mats.tireRubber);
      w.rotation.z = Math.PI / 2;
      w.position.set(wx, wy, wz);
      group.add(w);
      wheels.push(w);
    });

    const beacon = new THREE.Mesh(beaconGeo, mats.emeraldBeacon);
    beacon.position.set(0, 2.15, 0);
    group.add(vanBody, cabGlass, sign, beacon);

    registerHitProxy(
      group,
      'TAXI',
      'Pedir Taxi · Mapa Sky View',
      'Unidades y Sprinter verificadas en vivo',
      1.95,
      2.6,
      geometries,
      hitMeshes
    );
    entries.push({
      id: 'TAXI',
      label: 'Pedir Taxi',
      subtitle: 'Mapa Sky View en vivo',
      group,
      beaconMesh: beacon,
      wheels,
    });
  }

  // 6. COMERCIOS: Andean Artisan & Gastro Pavilion (South-West/Center)
  {
    const group = makePedestal(0, 6.9);
    const counterGeo = new THREE.BoxGeometry(1.85, 0.62, 1.05);
    const postGeo = new THREE.CylinderGeometry(0.08, 0.09, 1.55, 8);
    const awningGeo = new THREE.ConeGeometry(1.55, 0.62, 4);
    const vaseGeo = new THREE.CylinderGeometry(0.14, 0.2, 0.42, 10);
    geometries.push(counterGeo, postGeo, awningGeo, vaseGeo);

    const counter = new THREE.Mesh(counterGeo, mats.timberWarm);
    counter.position.y = 0.52;
    counter.castShadow = true;

    [
      [-0.82, 0.98, -0.44],
      [0.82, 0.98, -0.44],
      [-0.82, 0.98, 0.44],
      [0.82, 0.98, 0.44],
    ].forEach(([px, py, pz]) => {
      const post = new THREE.Mesh(postGeo, mats.timberWarm);
      post.position.set(px, py, pz);
      group.add(post);
    });

    const awning = new THREE.Mesh(awningGeo, mats.chuspaWeave);
    awning.position.y = 2.02;
    awning.rotation.y = Math.PI / 4;
    awning.castShadow = true;

    const vase1 = new THREE.Mesh(vaseGeo, mats.goldMetal);
    vase1.position.set(-0.42, 1.04, 0);
    const vase2 = new THREE.Mesh(vaseGeo, mats.terracotta);
    vase2.position.set(0.38, 1.04, 0.12);

    const beacon = new THREE.Mesh(beaconGeo, mats.emeraldBeacon);
    beacon.position.set(0, 2.75, 0);
    group.add(counter, awning, vase1, vase2, beacon);

    registerHitProxy(
      group,
      'COMERCIOS',
      'Comercios · Dynamic Flipcard',
      'Restaurantes, boticas, artesanía y más',
      1.95,
      3.0,
      geometries,
      hitMeshes
    );
    entries.push({
      id: 'COMERCIOS',
      label: 'Comercios',
      subtitle: 'Dynamic Flipcard Cusco',
      group,
      beaconMesh: beacon,
    });
  }

  return entries;
}
