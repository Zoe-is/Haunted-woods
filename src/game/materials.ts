import * as THREE from 'three';

export interface ProceduralMaterialSet {
  forestGround: THREE.MeshStandardMaterial;
  trailDirt: THREE.MeshStandardMaterial;
  bark: THREE.MeshStandardMaterial;
  pineFoliage: THREE.MeshStandardMaterial;
  cabinWood: THREE.MeshStandardMaterial;
  cabinRoof: THREE.MeshStandardMaterial;
  stone: THREE.MeshStandardMaterial;
  rustMetal: THREE.MeshStandardMaterial;
  waterGlow: THREE.MeshStandardMaterial;
  dispose: () => void;
}

function makeCanvasTexture(
  size: number,
  draw: (ctx: CanvasRenderingContext2D, size: number) => void,
  repeat = 1,
  isColor = true,
  maxAnisotropy = 4,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = maxAnisotropy;
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  return tex;
}

export function createProceduralMaterials(renderer: THREE.WebGLRenderer): ProceduralMaterialSet {
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const textures: THREE.Texture[] = [];

  // Forest floor moss + soil + pine needles
  const floorColor = makeCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#151d17';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 2400; i++) {
        const x = Math.random() * s;
        const y = Math.random() * s;
        const r = 1 + Math.random() * 4;
        ctx.fillStyle =
          Math.random() > 0.55
            ? 'rgba(28, 44, 30, 0.48)'
            : Math.random() > 0.4
              ? 'rgba(38, 29, 20, 0.42)'
              : 'rgba(11, 16, 13, 0.5)';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      // Fallen twigs / needles
      ctx.strokeStyle = 'rgba(54, 42, 28, 0.45)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 180; i++) {
        const x = Math.random() * s;
        const y = Math.random() * s;
        const ang = Math.random() * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.cos(ang) * 9, y + Math.sin(ang) * 9);
        ctx.stroke();
      }
    },
    28,
    true,
    maxAniso,
  );

  const floorBump = makeCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 1800; i++) {
        const v = Math.floor(70 + Math.random() * 115);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(Math.random() * s, Math.random() * s, 3, 3);
      }
    },
    28,
    false,
    maxAniso,
  );
  textures.push(floorColor, floorBump);

  // Tree bark texture
  const barkColor = makeCanvasTexture(
    128,
    (ctx, s) => {
      ctx.fillStyle = '#2d2118';
      ctx.fillRect(0, 0, s, s);
      for (let x = 0; x < s; x += 4) {
        ctx.fillStyle = Math.random() > 0.5 ? '#201610' : '#3a2b20';
        ctx.fillRect(x, 0, 2 + Math.random() * 2, s);
      }
      for (let i = 0; i < 160; i++) {
        ctx.fillStyle = 'rgba(15, 10, 7, 0.45)';
        ctx.fillRect(Math.random() * s, Math.random() * s, 2, 14);
      }
    },
    2,
    true,
    maxAniso,
  );

  const barkBump = makeCanvasTexture(
    128,
    (ctx, s) => {
      ctx.fillStyle = '#777';
      ctx.fillRect(0, 0, s, s);
      for (let x = 0; x < s; x += 3) {
        const v = Math.floor(55 + Math.random() * 140);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x, 0, 2, s);
      }
    },
    2,
    false,
    maxAniso,
  );
  textures.push(barkColor, barkBump);

  // Weathered timber planks for abandoned cabins
  const woodColor = makeCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#3b2c22';
      ctx.fillRect(0, 0, s, s);
      const plankH = 32;
      for (let y = 0; y < s; y += plankH) {
        ctx.fillStyle = y % 64 === 0 ? '#443328' : '#33251c';
        ctx.fillRect(0, y, s, plankH - 2);
        ctx.fillStyle = '#18110d';
        ctx.fillRect(0, y + plankH - 2, s, 2);
        for (let g = 0; g < 18; g++) {
          ctx.fillStyle = 'rgba(20, 14, 10, 0.25)';
          ctx.fillRect(0, y + Math.random() * (plankH - 3), s, 1);
        }
      }
    },
    2,
    true,
    maxAniso,
  );
  textures.push(woodColor);

  // Mossy rock / stone texture
  const stoneColor = makeCanvasTexture(
    128,
    (ctx, s) => {
      ctx.fillStyle = '#363b40';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 650; i++) {
        const v = Math.floor(38 + Math.random() * 44);
        ctx.fillStyle = `rgb(${v},${v + 4},${v + 8})`;
        ctx.fillRect(Math.random() * s, Math.random() * s, 5, 4);
      }
      // Moss patches
      for (let i = 0; i < 60; i++) {
        ctx.fillStyle = 'rgba(34, 58, 38, 0.35)';
        ctx.beginPath();
        ctx.arc(Math.random() * s, Math.random() * s, 4 + Math.random() * 7, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    2,
    true,
    maxAniso,
  );
  textures.push(stoneColor);

  const forestGround = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: floorColor,
    bumpMap: floorBump,
    bumpScale: 0.16,
    roughness: 0.94,
    metalness: 0.02,
  });

  const dirtColor = makeCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#292018';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 1600; i++) {
        ctx.fillStyle =
          Math.random() > 0.5 ? 'rgba(54, 42, 30, 0.48)' : 'rgba(20, 15, 11, 0.45)';
        ctx.beginPath();
        ctx.arc(Math.random() * s, Math.random() * s, 1 + Math.random() * 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
      for (let i = 0; i < 180; i++) {
        ctx.fillStyle = 'rgba(72, 62, 50, 0.35)';
        ctx.fillRect(Math.random() * s, Math.random() * s, 2 + Math.random() * 2, 2);
      }
    },
    10,
    true,
    maxAniso,
  );
  textures.push(dirtColor);

  const trailDirt = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: dirtColor,
    bumpMap: floorBump,
    bumpScale: 0.14,
    roughness: 0.93,
    metalness: 0.02,
  });

  const bark = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: barkColor,
    bumpMap: barkBump,
    bumpScale: 0.18,
    roughness: 0.9,
    metalness: 0.02,
  });

  const pineFoliage = new THREE.MeshStandardMaterial({
    color: 0xffffff, // tinted per-instance
    roughness: 0.82,
    metalness: 0.04,
  });

  const cabinWood = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: woodColor,
    bumpMap: woodColor,
    bumpScale: 0.12,
    roughness: 0.84,
    metalness: 0.05,
  });

  const cabinRoof = new THREE.MeshStandardMaterial({
    color: 0x20262b,
    roughness: 0.72,
    metalness: 0.18,
  });

  const stone = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: stoneColor,
    bumpMap: stoneColor,
    bumpScale: 0.2,
    roughness: 0.88,
    metalness: 0.06,
  });

  const rustMetal = new THREE.MeshStandardMaterial({
    color: 0x4b5563,
    roughness: 0.42,
    metalness: 0.78,
  });

  const waterGlow = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.95,
    roughness: 0.15,
    metalness: 0.1,
  });

  return {
    forestGround,
    trailDirt,
    bark,
    pineFoliage,
    cabinWood,
    cabinRoof,
    stone,
    rustMetal,
    waterGlow,
    dispose: () => {
      textures.forEach((t) => t.dispose());
      forestGround.dispose();
      trailDirt.dispose();
      bark.dispose();
      pineFoliage.dispose();
      cabinWood.dispose();
      cabinRoof.dispose();
      stone.dispose();
      rustMetal.dispose();
      waterGlow.dispose();
    },
  };
}
