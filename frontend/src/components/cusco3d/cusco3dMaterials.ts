import * as THREE from 'three';

export interface CuscoMaterialKit {
  incaStone: THREE.MeshStandardMaterial;
  stoneDark: THREE.MeshStandardMaterial;
  andeanGrass: THREE.MeshStandardMaterial;
  plazaCobble: THREE.MeshStandardMaterial;
  chuspaWeave: THREE.MeshStandardMaterial;
  terracotta: THREE.MeshStandardMaterial;
  stuccoWall: THREE.MeshStandardMaterial;
  goldMetal: THREE.MeshPhysicalMaterial;
  imperialBlue: THREE.MeshPhysicalMaterial;
  rubyAccent: THREE.MeshStandardMaterial;
  emeraldBeacon: THREE.MeshStandardMaterial;
  cobaltBeacon: THREE.MeshStandardMaterial;
  skinWarm: THREE.MeshStandardMaterial;
  hairObsidian: THREE.MeshStandardMaterial;
  timberWarm: THREE.MeshStandardMaterial;
  tireRubber: THREE.MeshStandardMaterial;
  chromeTrim: THREE.MeshStandardMaterial;
  glassCanopy: THREE.MeshPhysicalMaterial;
  warmWindow: THREE.MeshStandardMaterial;
  contactShadow: THREE.MeshBasicMaterial;
  textures: THREE.Texture[];
  dispose: () => void;
}

function makeCanvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1,
  isColor = true
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    draw(ctx, width, height);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAnisotropy;
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

function createIncaStoneTexture(maxAnisotropy: number): THREE.CanvasTexture {
  return makeCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#8b8375';
      ctx.fillRect(0, 0, w, h);
      const rows = 6;
      const rowH = h / rows;
      for (let r = 0; r < rows; r++) {
        const cols = 4 + (r % 2);
        const colW = w / cols;
        const offset = (r % 2) * (colW * 0.45);
        for (let c = -1; c <= cols; c++) {
          const x = c * colW + offset;
          const y = r * rowH;
          const shade = 126 + ((r * 17 + c * 29) % 28);
          ctx.fillStyle = `rgb(${shade}, ${shade - 8}, ${shade - 20})`;
          ctx.fillRect(x + 2, y + 2, colW - 4, rowH - 4);
          ctx.strokeStyle = 'rgba(40, 35, 28, 0.55)';
          ctx.lineWidth = 2;
          ctx.strokeRect(x + 1.5, y + 1.5, colW - 3, rowH - 3);
        }
      }
      // Subtle moss / mineral grain
      for (let i = 0; i < 240; i++) {
        const px = (i * 73) % w;
        const py = (i * 137) % h;
        ctx.fillStyle = i % 5 === 0 ? 'rgba(66, 94, 58, 0.22)' : 'rgba(255,255,255,0.08)';
        ctx.fillRect(px, py, 2, 2);
      }
    },
    maxAnisotropy,
    3,
    3
  );
}

function createCobbleTexture(maxAnisotropy: number): THREE.CanvasTexture {
  return makeCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#c8beab';
      ctx.fillRect(0, 0, w, h);
      const step = 32;
      for (let y = 0; y < h; y += step) {
        const shift = ((y / step) % 2) * 16;
        for (let x = -step; x < w + step; x += step) {
          const v = 185 + (((x + y) * 13) % 26);
          ctx.fillStyle = `rgb(${v}, ${v - 9}, ${v - 22})`;
          ctx.beginPath();
          ctx.roundRect(x + shift + 2, y + 2, step - 4, step - 4, 5);
          ctx.fill();
          ctx.strokeStyle = 'rgba(72, 62, 46, 0.35)';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      }
    },
    maxAnisotropy,
    5,
    5
  );
}

function createChuspaWeaveTexture(maxAnisotropy: number): THREE.CanvasTexture {
  return makeCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#991b1b';
      ctx.fillRect(0, 0, w, h);
      // Striped bands
      const bands = [
        { y: 0, h: 26, color: '#041e42' },
        { y: 26, h: 12, color: '#f6c700' },
        { y: 38, h: 20, color: '#15803d' },
        { y: 198, h: 20, color: '#15803d' },
        { y: 218, h: 12, color: '#f6c700' },
        { y: 230, h: 26, color: '#041e42' },
      ];
      bands.forEach((b) => {
        ctx.fillStyle = b.color;
        ctx.fillRect(0, b.y, w, b.h);
      });
      // Andean diamonds in center band
      for (let x = 16; x < w; x += 44) {
        ctx.fillStyle = '#f6c700';
        ctx.beginPath();
        ctx.moveTo(x, 78);
        ctx.lineTo(x + 20, 128);
        ctx.lineTo(x, 178);
        ctx.lineTo(x - 20, 128);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#041e42';
        ctx.beginPath();
        ctx.moveTo(x, 98);
        ctx.lineTo(x + 11, 128);
        ctx.lineTo(x, 158);
        ctx.lineTo(x - 11, 128);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#faf7f0';
        ctx.fillRect(x - 3, 125, 6, 6);
      }
    },
    maxAnisotropy,
    1,
    1
  );
}

function createTerracottaTexture(maxAnisotropy: number): THREE.CanvasTexture {
  return makeCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#b4532a';
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 24) {
        for (let x = 0; x < w; x += 24) {
          const shade = ((x + y) % 48 === 0) ? '#9a3f1d' : '#c25b30';
          ctx.fillStyle = shade;
          ctx.fillRect(x + 1, y + 1, 22, 22);
          ctx.fillStyle = 'rgba(255, 220, 185, 0.14)';
          ctx.fillRect(x + 2, y + 2, 18, 4);
        }
      }
    },
    maxAnisotropy,
    2,
    2
  );
}

function createGrassTexture(maxAnisotropy: number): THREE.CanvasTexture {
  return makeCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#4a7043';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 650; i++) {
        const px = (i * 59) % w;
        const py = (i * 113) % h;
        ctx.fillStyle =
          i % 3 === 0 ? 'rgba(92, 134, 72, 0.35)' : 'rgba(42, 68, 38, 0.28)';
        ctx.fillRect(px, py, 3, 5);
      }
    },
    maxAnisotropy,
    8,
    8
  );
}

function createContactShadowTexture(maxAnisotropy: number): THREE.CanvasTexture {
  return makeCanvasTexture(
    128,
    128,
    (ctx, w, h) => {
      const grad = ctx.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2);
      grad.addColorStop(0, 'rgba(4, 18, 32, 0.65)');
      grad.addColorStop(0.5, 'rgba(4, 18, 32, 0.25)');
      grad.addColorStop(1, 'rgba(4, 18, 32, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    },
    maxAnisotropy,
    1,
    1
  );
}

export function createCuscoMaterialKit(
  maxAnisotropy: number,
  isSoftwareGl: boolean
): CuscoMaterialKit {
  const stoneTex = createIncaStoneTexture(maxAnisotropy);
  const cobbleTex = createCobbleTexture(maxAnisotropy);
  const weaveTex = createChuspaWeaveTexture(maxAnisotropy);
  const roofTex = createTerracottaTexture(maxAnisotropy);
  const grassTex = createGrassTexture(maxAnisotropy);
  const shadowTex = createContactShadowTexture(maxAnisotropy);

  const textures = [stoneTex, cobbleTex, weaveTex, roofTex, grassTex, shadowTex];

  const incaStone = new THREE.MeshStandardMaterial({
    map: stoneTex,
    roughness: 0.88,
    metalness: 0.04,
  });

  const stoneDark = new THREE.MeshStandardMaterial({
    color: 0x575248,
    roughness: 0.92,
    metalness: 0.05,
  });

  const andeanGrass = new THREE.MeshStandardMaterial({
    map: grassTex,
    vertexColors: true,
    roughness: 0.9,
    metalness: 0.02,
  });

  const plazaCobble = new THREE.MeshStandardMaterial({
    map: cobbleTex,
    roughness: 0.78,
    metalness: 0.06,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const chuspaWeave = new THREE.MeshStandardMaterial({
    map: weaveTex,
    roughness: 0.86,
    metalness: 0.04,
  });

  const terracotta = new THREE.MeshStandardMaterial({
    map: roofTex,
    roughness: 0.72,
    metalness: 0.05,
  });

  const stuccoWall = new THREE.MeshStandardMaterial({
    color: 0xfaf4e6,
    roughness: 0.82,
    metalness: 0.02,
  });

  const goldMetal = new THREE.MeshPhysicalMaterial({
    color: 0xf6c700,
    metalness: 0.92,
    roughness: 0.16,
    anisotropy: 0.75,
    clearcoat: 0.35,
    clearcoatRoughness: 0.18,
  });

  const imperialBlue = new THREE.MeshPhysicalMaterial({
    color: 0x072959,
    metalness: 0.45,
    roughness: 0.32,
    clearcoat: 0.6,
    clearcoatRoughness: 0.18,
  });

  const rubyAccent = new THREE.MeshStandardMaterial({
    color: 0xc81e3b,
    roughness: 0.48,
    metalness: 0.12,
  });

  const emeraldBeacon = new THREE.MeshStandardMaterial({
    color: 0x16a34a,
    emissive: 0x0f6a31,
    emissiveIntensity: 0.45,
    roughness: 0.25,
    metalness: 0.3,
  });

  const cobaltBeacon = new THREE.MeshStandardMaterial({
    color: 0x1d56f0,
    emissive: 0x143da8,
    emissiveIntensity: 0.45,
    roughness: 0.25,
    metalness: 0.35,
  });

  const skinWarm = new THREE.MeshStandardMaterial({
    color: 0xc2714c,
    roughness: 0.65,
    metalness: 0.02,
  });

  const hairObsidian = new THREE.MeshStandardMaterial({
    color: 0x181c22,
    roughness: 0.52,
    metalness: 0.08,
  });

  const timberWarm = new THREE.MeshStandardMaterial({
    color: 0x6b3e22,
    roughness: 0.82,
    metalness: 0.04,
  });

  const tireRubber = new THREE.MeshStandardMaterial({
    color: 0x1a1e24,
    roughness: 0.88,
    metalness: 0.06,
  });

  const chromeTrim = new THREE.MeshStandardMaterial({
    color: 0xdbe3ec,
    metalness: 0.94,
    roughness: 0.14,
  });

  const glassCanopy = new THREE.MeshPhysicalMaterial({
    color: 0xa5d8ff,
    metalness: 0.08,
    roughness: 0.08,
    transmission: isSoftwareGl ? 0 : 0.78,
    transparent: true,
    opacity: isSoftwareGl ? 0.55 : 0.96,
    ior: 1.5,
    thickness: 0.6,
    clearcoat: 1.0,
  });

  const warmWindow = new THREE.MeshStandardMaterial({
    color: 0xffe49e,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.65,
    roughness: 0.2,
    metalness: 0.1,
  });

  const contactShadow = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.52,
  });

  const allMaterials: THREE.Material[] = [
    incaStone,
    stoneDark,
    andeanGrass,
    plazaCobble,
    chuspaWeave,
    terracotta,
    stuccoWall,
    goldMetal,
    imperialBlue,
    rubyAccent,
    emeraldBeacon,
    cobaltBeacon,
    skinWarm,
    hairObsidian,
    timberWarm,
    tireRubber,
    chromeTrim,
    glassCanopy,
    warmWindow,
    contactShadow,
  ];

  return {
    incaStone,
    stoneDark,
    andeanGrass,
    plazaCobble,
    chuspaWeave,
    terracotta,
    stuccoWall,
    goldMetal,
    imperialBlue,
    rubyAccent,
    emeraldBeacon,
    cobaltBeacon,
    skinWarm,
    hairObsidian,
    timberWarm,
    tireRubber,
    chromeTrim,
    glassCanopy,
    warmWindow,
    contactShadow,
    textures,
    dispose: () => {
      textures.forEach((t) => t.dispose());
      allMaterials.forEach((m) => m.dispose());
    },
  };
}
