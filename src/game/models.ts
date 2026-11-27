import * as THREE from 'three';
import type { CabinData, GhostArchetype } from './types.ts';
import type { ProceduralMaterialSet } from './materials.ts';

// Shared contact shadow disc builder so nothing floats
export function createContactShadow(radius: number): THREE.Mesh {
  const geo = new THREE.CircleGeometry(radius, 18);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    color: 0x020406,
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.025;
  return mesh;
}

// Composite 6-part Survivor Character (grounded bottom-center at y=0)
export function createSurvivorRig(accentHex: string): {
  group: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Group;
  bodyGroup: THREE.Group;
  headlamp: THREE.SpotLight;
  sprayerNozzleWorld: THREE.Object3D;
} {
  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);
  group.add(createContactShadow(0.62));

  const coatMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(accentHex).lerp(new THREE.Color(0x111820), 0.72),
    roughness: 0.84,
    metalness: 0.06,
  });
  const pantMat = new THREE.MeshStandardMaterial({ color: 0x13171e, roughness: 0.88, metalness: 0.04 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x0b0d10, roughness: 0.65, metalness: 0.15 });
  const tankMat = new THREE.MeshStandardMaterial({ color: 0x0369a1, roughness: 0.25, metalness: 0.5 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xc29b82, roughness: 0.68, metalness: 0.02 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.25, metalness: 0.85 });

  // Legs + boots
  const legGeo = new THREE.CylinderGeometry(0.11, 0.09, 0.76, 10);
  const leftLeg = new THREE.Mesh(legGeo, pantMat);
  leftLeg.position.set(-0.14, 0.42, 0);
  const bootL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.26), bootMat);
  bootL.position.set(0, -0.34, -0.04);
  leftLeg.add(bootL);

  const rightLeg = new THREE.Mesh(legGeo, pantMat);
  rightLeg.position.set(0.14, 0.42, 0);
  const bootR = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.26), bootMat);
  bootR.position.set(0, -0.34, -0.04);
  rightLeg.add(bootR);
  bodyGroup.add(leftLeg, rightLeg);

  // Torso jacket
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.66, 0.3), coatMat);
  torso.position.set(0, 1.12, 0);
  torso.castShadow = true;
  bodyGroup.add(torso);

  // Backpack pressurized water tank
  const pack = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.5, 12), tankMat);
  pack.position.set(0, 1.14, 0.22);
  const packCap = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 0.1, 10), metalMat);
  packCap.position.set(0, 0.28, 0);
  pack.add(packCap);
  bodyGroup.add(pack);

  // Head + hood + headlamp
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 14, 14), skinMat);
  head.position.set(0, 1.64, 0);
  const hood = new THREE.Mesh(
    new THREE.SphereGeometry(0.205, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.62),
    coatMat,
  );
  hood.rotation.x = 0.2;
  head.add(hood);

  const lampHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.08, 10), metalMat);
  lampHousing.rotation.x = Math.PI / 2;
  lampHousing.position.set(0, 0.1, -0.19);
  const lampLens = new THREE.Mesh(
    new THREE.CircleGeometry(0.042, 10),
    new THREE.MeshBasicMaterial({ color: 0xfffbeb }),
  );
  lampLens.rotation.y = Math.PI;
  lampLens.position.set(0, 0, -0.041);
  lampHousing.add(lampLens);
  head.add(lampHousing);
  bodyGroup.add(head);

  // Left arm
  const leftArm = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.07, 0.56, 8), coatMat);
  leftArm.position.set(-0.34, 1.12, 0);
  bodyGroup.add(leftArm);

  // Right arm holding water sprayer
  const rightArm = new THREE.Group();
  rightArm.position.set(0.34, 1.32, 0);
  const armMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.07, 0.52, 8), coatMat);
  armMesh.rotation.x = Math.PI / 2.4;
  armMesh.position.set(0, -0.1, -0.2);
  rightArm.add(armMesh);

  const sprayerBody = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.14, 0.42), tankMat);
  sprayerBody.position.set(0, -0.18, -0.45);
  const sprayerNozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.045, 0.18, 10), metalMat);
  sprayerNozzle.rotation.x = Math.PI / 2;
  sprayerNozzle.position.set(0, 0.02, -0.26);
  sprayerBody.add(sprayerNozzle);
  const sprayerNozzleWorld = new THREE.Object3D();
  sprayerNozzleWorld.position.set(0, 0, -0.11);
  sprayerNozzle.add(sprayerNozzleWorld);
  rightArm.add(sprayerBody);
  bodyGroup.add(rightArm);

  // SpotLight flashlight
  const headlamp = new THREE.SpotLight(0xfef3c7, 2.8, 36, Math.PI / 5.2, 0.55, 1.5);
  headlamp.position.set(0, 1.68, -0.22);
  headlamp.target.position.set(0, 1.45, -14);
  bodyGroup.add(headlamp);
  bodyGroup.add(headlamp.target);

  return { group, leftLeg, rightLeg, leftArm, rightArm, bodyGroup, headlamp, sprayerNozzleWorld };
}

// First-person handheld Water Sprayer viewmodel attached to camera
export function createFirstPersonSprayer(): {
  group: THREE.Group;
  nozzleTip: THREE.Object3D;
  gaugeFill: THREE.Mesh;
} {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45, metalness: 0.65 });
  const tankMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.22, metalness: 0.3 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.2, metalness: 0.9 });

  const housing = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.12, 0.36), bodyMat);
  const canister = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.22, 12), tankMat);
  canister.rotation.x = Math.PI / 2;
  canister.position.set(0, -0.05, 0.04);

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.032, 0.22, 12), brassMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.02, -0.26);

  const gaugeFill = new THREE.Mesh(
    new THREE.BoxGeometry(0.025, 0.02, 0.14),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
  );
  gaugeFill.position.set(-0.058, 0.02, 0.0);

  const nozzleTip = new THREE.Object3D();
  nozzleTip.position.set(0, 0.02, -0.38);

  group.add(housing, canister, barrel, gaugeFill, nozzleTip);
  group.position.set(0.28, -0.24, -0.42);
  return { group, nozzleTip, gaugeFill };
}

// Composite 5-8 part terrifying Ghost Model differentiated by archetype
export function createGhostRig(archetype: GhostArchetype): {
  group: THREE.Group;
  coreMesh: THREE.Group;
  auraLight: THREE.PointLight;
  eyeMeshes: THREE.Mesh[];
} {
  const group = new THREE.Group();
  const coreMesh = new THREE.Group();
  group.add(coreMesh);
  group.add(createContactShadow(0.7));

  const palette: Record<GhostArchetype, { shroud: number; eye: number; emissive: number }> = {
    fast: { shroud: 0x261215, eye: 0xff2e43, emissive: 0x7f1d1d },
    shadow: { shroud: 0x07080c, eye: 0xe2e8f0, emissive: 0x1e293b },
    screamer: { shroud: 0x261a38, eye: 0xd946ef, emissive: 0x581c87 },
    hunter: { shroud: 0x1b2419, eye: 0xf59e0b, emissive: 0x78350f },
  };
  const pal = palette[archetype];

  const shroudMat = new THREE.MeshStandardMaterial({
    color: pal.shroud,
    emissive: pal.emissive,
    emissiveIntensity: 0.4,
    roughness: 0.72,
    metalness: 0.1,
    transparent: true,
    opacity: archetype === 'shadow' ? 0.92 : 0.88,
  });

  const skullMat = new THREE.MeshStandardMaterial({
    color: archetype === 'shadow' ? 0x111827 : 0xcbd5e1,
    emissive: pal.emissive,
    emissiveIntensity: 0.25,
    roughness: 0.5,
  });

  const eyeMat = new THREE.MeshBasicMaterial({ color: pal.eye });

  // Flowing tattered lower cloak (Lathe profile)
  const cloakPts = [
    new THREE.Vector2(0.55, 0.08),
    new THREE.Vector2(0.42, 0.65),
    new THREE.Vector2(0.32, 1.35),
    new THREE.Vector2(0.24, 1.78),
  ];
  const cloak = new THREE.Mesh(new THREE.LatheGeometry(cloakPts, 10), shroudMat);
  coreMesh.add(cloak);

  // Upper ribcage / torso hunched form
  const torso = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.9, 8), shroudMat);
  torso.position.set(0, 1.55, 0);
  torso.rotation.x = archetype === 'fast' ? 0.35 : 0.12;
  coreMesh.add(torso);

  // Head / skull
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 12), skullMat);
  head.scale.set(0.88, archetype === 'screamer' ? 1.38 : 1.1, 0.92);
  head.position.set(0, 2.08, archetype === 'fast' ? -0.15 : 0);
  coreMesh.add(head);

  // Glowing eyes
  const eyeGeo = new THREE.SphereGeometry(0.045, 8, 8);
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(-0.09, 0.03, -0.2);
  const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeR.position.set(0.09, 0.03, -0.2);
  head.add(eyeL, eyeR);

  // Long clawed arms
  const armGeo = new THREE.CylinderGeometry(0.055, 0.02, 0.95, 7);
  const armL = new THREE.Mesh(armGeo, shroudMat);
  armL.position.set(-0.38, 1.55, -0.25);
  armL.rotation.set(1.15, 0, -0.22);
  const armR = new THREE.Mesh(armGeo, shroudMat);
  armR.position.set(0.38, 1.55, -0.25);
  armR.rotation.set(1.15, 0, 0.22);
  coreMesh.add(armL, armR);

  // Archetype signature silhouette details
  if (archetype === 'hunter') {
    const antlerMat = new THREE.MeshStandardMaterial({ color: 0x3f2e21, roughness: 0.75 });
    const hornL = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.65, 6), antlerMat);
    hornL.position.set(-0.18, 0.34, 0.05);
    hornL.rotation.z = 0.48;
    const hornR = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.65, 6), antlerMat);
    hornR.position.set(0.18, 0.34, 0.05);
    hornR.rotation.z = -0.48;
    head.add(hornL, hornR);
  } else if (archetype === 'screamer') {
    const jaw = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.06, 0.24, 8), shroudMat);
    jaw.position.set(0, -0.14, -0.14);
    head.add(jaw);
  } else if (archetype === 'shadow') {
    coreMesh.scale.set(1.05, 1.24, 1.05);
  }

  const auraLight = new THREE.PointLight(pal.eye, 1.6, 11, 1.8);
  auraLight.position.set(0, 1.75, 0);
  coreMesh.add(auraLight);

  return { group, coreMesh, auraLight, eyeMeshes: [eyeL, eyeR] };
}

// Composite 7-part Abandoned Cabin with open doorway, porch, roof & flickering lantern
export function createCabinMesh(
  cabin: CabinData,
  mats: ProceduralMaterialSet,
): { group: THREE.Group; doorMesh: THREE.Mesh; lanternLight: THREE.PointLight } {
  const group = new THREE.Group();
  const w = cabin.width;
  const d = cabin.depth;
  const h = 3.2;

  // Timber floor deck
  const floor = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.24, d + 1.8), mats.cabinWood);
  floor.position.set(0, 0.12, 0.6);
  floor.receiveShadow = true;
  group.add(floor);

  // Back wall
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.28), mats.cabinWood);
  backWall.position.set(0, h / 2 + 0.18, -d / 2);
  backWall.castShadow = true;
  backWall.receiveShadow = true;
  group.add(backWall);

  // Side walls
  const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.28, h, d), mats.cabinWood);
  sideL.position.set(-w / 2, h / 2 + 0.18, 0);
  sideL.castShadow = true;
  const sideR = new THREE.Mesh(new THREE.BoxGeometry(0.28, h, d), mats.cabinWood);
  sideR.position.set(w / 2, h / 2 + 0.18, 0);
  sideR.castShadow = true;
  group.add(sideL, sideR);

  // Front wall split around wide doorway (2.4m wide)
  const frontSegW = (w - 2.4) / 2;
  const frontL = new THREE.Mesh(new THREE.BoxGeometry(frontSegW, h, 0.28), mats.cabinWood);
  frontL.position.set(-w / 2 + frontSegW / 2, h / 2 + 0.18, d / 2);
  const frontR = new THREE.Mesh(new THREE.BoxGeometry(frontSegW, h, 0.28), mats.cabinWood);
  frontR.position.set(w / 2 - frontSegW / 2, h / 2 + 0.18, d / 2);
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.7, 0.3), mats.cabinWood);
  lintel.position.set(0, h - 0.15, d / 2);
  group.add(frontL, frontR, lintel);

  // Door mesh (visible when locked, swings open when unlocked)
  const doorMesh = new THREE.Mesh(
    new THREE.BoxGeometry(2.3, 2.5, 0.16),
    new THREE.MeshStandardMaterial({ color: 0x261a12, roughness: 0.78 }),
  );
  doorMesh.position.set(0, 1.45, d / 2);
  doorMesh.visible = cabin.locked;
  group.add(doorMesh);

  // Pitched A-frame roof
  const roofL = new THREE.Mesh(new THREE.BoxGeometry(w * 0.65, 0.22, d + 2.2), mats.cabinRoof);
  roofL.position.set(-w * 0.26, h + 0.9, 0.4);
  roofL.rotation.z = 0.55;
  const roofR = new THREE.Mesh(new THREE.BoxGeometry(w * 0.65, 0.22, d + 2.2), mats.cabinRoof);
  roofR.position.set(w * 0.26, h + 0.9, 0.4);
  roofR.rotation.z = -0.55;
  group.add(roofL, roofR);

  // Porch posts & hanging flickering lantern
  const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 3.0, 8), mats.cabinWood);
  postL.position.set(-w * 0.42, 1.65, d / 2 + 1.25);
  const postR = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 3.0, 8), mats.cabinWood);
  postR.position.set(w * 0.42, 1.65, d / 2 + 1.25);
  group.add(postL, postR);

  const lanternGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.12, 0.1, 0.26, 8),
    new THREE.MeshBasicMaterial({ color: 0xfbbf24 }),
  );
  lanternGlass.position.set(1.5, 2.55, d / 2 + 0.8);
  group.add(lanternGlass);

  const lanternLight = new THREE.PointLight(0xf59e0b, 3.2, 16, 1.6);
  lanternLight.position.set(1.5, 2.45, d / 2 + 0.8);
  group.add(lanternLight);

  group.rotation.y = cabin.rotationY;
  return { group, doorMesh, lanternLight };
}

// Composite 5-part Water Refill Station
export function createWaterStationMesh(mats: ProceduralMaterialSet): THREE.Group {
  const group = new THREE.Group();
  group.add(createContactShadow(1.35));

  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.18, 0.85, 12), mats.stone);
  base.position.y = 0.425;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.12, 8, 16), mats.stone);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.88;

  const waterSurface = new THREE.Mesh(new THREE.CircleGeometry(0.84, 16), mats.waterGlow);
  waterSurface.rotation.x = -Math.PI / 2;
  waterSurface.position.y = 0.83;

  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 1.4, 8), mats.rustMetal);
  pipe.position.set(0.65, 1.2, 0);
  const valve = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.04, 6, 12), mats.rustMetal);
  valve.position.set(0.65, 1.75, 0.12);

  const beacon = new THREE.PointLight(0x38bdf8, 2.2, 12, 1.6);
  beacon.position.y = 1.4;

  group.add(base, rim, waterSurface, pipe, valve, beacon);
  return group;
}

// Composite 5-part Emergency Generator
export function createGeneratorMesh(mats: ProceduralMaterialSet): {
  group: THREE.Group;
  beaconMesh: THREE.Mesh;
  beaconLight: THREE.PointLight;
} {
  const group = new THREE.Group();
  group.add(createContactShadow(1.15));

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.9, 0.95), mats.rustMetal);
  chassis.position.y = 0.48;
  const tank = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.24, 1.0, 10),
    new THREE.MeshStandardMaterial({ color: 0x7f1d1d, roughness: 0.48, metalness: 0.35 }),
  );
  tank.rotation.z = Math.PI / 2;
  tank.position.set(0, 1.05, 0);

  const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.75, 8), mats.rustMetal);
  exhaust.position.set(-0.5, 1.25, -0.25);

  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xef4444,
    emissiveIntensity: 1.5,
    roughness: 0.2,
  });
  const beaconMesh = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), beaconMat);
  beaconMesh.position.set(0.48, 1.15, 0.25);

  const beaconLight = new THREE.PointLight(0xef4444, 1.9, 12, 1.7);
  beaconLight.position.set(0.48, 1.3, 0.25);

  group.add(chassis, tank, exhaust, beaconMesh, beaconLight);
  return { group, beaconMesh, beaconLight };
}

// Composite Rock Cave Archway
export function createCaveMesh(mats: ProceduralMaterialSet): THREE.Group {
  const group = new THREE.Group();
  const pillarL = new THREE.Mesh(new THREE.DodecahedronGeometry(2.3, 1), mats.stone);
  pillarL.scale.set(1.0, 1.6, 1.3);
  pillarL.position.set(-2.9, 1.8, 0);

  const pillarR = new THREE.Mesh(new THREE.DodecahedronGeometry(2.2, 1), mats.stone);
  pillarR.scale.set(1.0, 1.6, 1.3);
  pillarR.position.set(2.9, 1.8, 0);

  const archTop = new THREE.Mesh(new THREE.DodecahedronGeometry(2.8, 1), mats.stone);
  archTop.scale.set(1.75, 0.85, 1.5);
  archTop.position.set(0, 4.1, -0.5);

  const backRock = new THREE.Mesh(new THREE.DodecahedronGeometry(3.5, 1), mats.stone);
  backRock.scale.set(1.3, 1.25, 0.9);
  backRock.position.set(0, 2.2, -4.4);

  const crystal = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.45, 0),
    new THREE.MeshStandardMaterial({
      color: 0xa855f7,
      emissive: 0x7e22ce,
      emissiveIntensity: 1.4,
      roughness: 0.15,
    }),
  );
  crystal.position.set(0, 0.65, -2.1);

  const caveLight = new THREE.PointLight(0x9333ea, 1.8, 12, 1.7);
  caveLight.position.set(0, 1.5, -1.6);

  group.add(pillarL, pillarR, archTop, backRock, crystal, caveLight);
  return group;
}

// Composite Abandoned Campsite (tent, ember pit, log seats)
export function createCampsiteMesh(mats: ProceduralMaterialSet): {
  group: THREE.Group;
  emberLight: THREE.PointLight;
} {
  const group = new THREE.Group();
  const tentMat = new THREE.MeshStandardMaterial({ color: 0x3f4e3a, roughness: 0.88, side: THREE.DoubleSide });
  const tent = new THREE.Mesh(new THREE.ConeGeometry(1.9, 2.1, 4), tentMat);
  tent.rotation.y = Math.PI / 4;
  tent.position.set(-2.4, 1.05, -1.2);
  group.add(tent);

  // Firepit stones + glowing embers
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2;
    const s = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), mats.stone);
    s.position.set(Math.cos(ang) * 0.72, 0.16, Math.sin(ang) * 0.72);
    group.add(s);
  }
  const embers = new THREE.Mesh(
    new THREE.SphereGeometry(0.42, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0x7c2d12, emissive: 0xea580c, emissiveIntensity: 1.3 }),
  );
  embers.scale.y = 0.35;
  embers.position.y = 0.12;
  group.add(embers);

  const log1 = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 2.2, 8), mats.bark);
  log1.rotation.z = Math.PI / 2;
  log1.position.set(0, 0.2, 1.65);
  group.add(log1);

  const emberLight = new THREE.PointLight(0xf97316, 1.7, 11, 1.7);
  emberLight.position.set(0, 0.65, 0);
  group.add(emberLight);

  return { group, emberLight };
}

// Composite Exit Gate (iron pillars + lock status lanterns)
export function createExitGateMesh(mats: ProceduralMaterialSet): {
  group: THREE.Group;
  leftGate: THREE.Mesh;
  rightGate: THREE.Mesh;
  statusLight: THREE.PointLight;
  beaconMat: THREE.MeshStandardMaterial;
} {
  const group = new THREE.Group();
  const pillarL = new THREE.Mesh(new THREE.BoxGeometry(1.1, 4.8, 1.1), mats.stone);
  pillarL.position.set(-3.1, 2.4, 0);
  const pillarR = new THREE.Mesh(new THREE.BoxGeometry(1.1, 4.8, 1.1), mats.stone);
  pillarR.position.set(3.1, 2.4, 0);
  const archBeam = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.75, 1.2), mats.stone);
  archBeam.position.set(0, 4.9, 0);

  const leftGate = new THREE.Mesh(new THREE.BoxGeometry(2.5, 3.8, 0.18), mats.rustMetal);
  leftGate.position.set(-1.3, 1.9, 0);
  const rightGate = new THREE.Mesh(new THREE.BoxGeometry(2.5, 3.8, 0.18), mats.rustMetal);
  rightGate.position.set(1.3, 1.9, 0);

  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xef4444,
    emissiveIntensity: 1.8,
  });
  const beaconL = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 10), beaconMat);
  beaconL.position.set(-3.1, 5.1, 0.4);
  const beaconR = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 10), beaconMat);
  beaconR.position.set(3.1, 5.1, 0.4);

  const statusLight = new THREE.PointLight(0xef4444, 3.2, 22, 1.5);
  statusLight.position.set(0, 4.2, 1.2);

  group.add(pillarL, pillarR, archBeam, leftGate, rightGate, beaconL, beaconR, statusLight);
  return { group, leftGate, rightGate, statusLight, beaconMat };
}
