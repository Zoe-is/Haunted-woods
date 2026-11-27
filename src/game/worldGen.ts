import type {
  CabinData,
  CampsiteData,
  CaveData,
  CircleCollider,
  CollectibleItem,
  FenceSegment,
  GameMode,
  GeneratorData,
  GhostArchetype,
  GhostState,
  ObjectiveState,
  PlayerState,
  RockInstanceData,
  TrailNode,
  TreeInstanceData,
  WaterStationData,
  WorldLayout,
} from './types.ts';

export const WORLD_RADIUS = 88;
export const PLAYER_RADIUS = 0.55;
export const REVIVE_RANGE = 3.4;
export const REVIVE_DURATION = 2.8;
export const DOWNED_DURATION = 35;
export const POST_REVIVE_INVULN_MS = 5000;
export const WATER_SPRAY_RANGE = 12.5;
export const WATER_SPRAY_DRAIN_PER_SEC = 20;
export const WATER_SHARE_AMOUNT = 25;
export const WATER_SHARE_RANGE = 4.2;

export function createRng(seed: number): () => number {
  let s = (seed >>> 0) || 1337;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

export function groundHeightAt(x: number, z: number): number {
  // Flat clearings around key landmarks so cabins, stations, and spawn sit flush
  const dOrigin = Math.hypot(x, z);
  const dRanger = Math.hypot(x - 0, z + 24);
  const dExit = Math.hypot(x - 0, z + 74);
  const dCabinW = Math.hypot(x + 42, z - 18);
  const dCabinE = Math.hypot(x - 45, z - 22);
  const dCaveNW = Math.hypot(x + 46, z + 44);
  const dCaveE = Math.hypot(x - 54, z + 18);

  const flatBlend = Math.min(
    1,
    Math.max(0, (dOrigin - 10) / 8),
    Math.max(0, (dRanger - 9) / 6),
    Math.max(0, (dExit - 9) / 6),
    Math.max(0, (dCabinW - 8) / 6),
    Math.max(0, (dCabinE - 8) / 6),
    Math.max(0, (dCaveNW - 7) / 6),
    Math.max(0, (dCaveE - 7) / 6),
  );

  const rolling =
    Math.sin(x * 0.045) * Math.cos(z * 0.045) * 1.45 +
    Math.sin(x * 0.11 + z * 0.08) * 0.42;

  // Perimeter rise forming natural dark forest basin rim
  const distFromCenter = Math.hypot(x, z);
  const rim = distFromCenter > 78 ? Math.pow((distFromCenter - 78) / 14, 1.6) * 3.8 : 0;

  return rolling * flatBlend + rim;
}

const LORE_NOTES: { title: string; text: string }[] = [
  {
    title: 'Ranger Log #04',
    text: 'The mist moved against the wind tonight. Keep your pressure canister full — the pale ones recoil from clean spring water.',
  },
  {
    title: 'Torn Camp Journal',
    text: 'Do not turn your back to the pines. The Shadow stands still when you look straight at it, then closes the gap the moment you blink.',
  },
  {
    title: 'Gatekeeper Note',
    text: 'Three emergency generators feed the North Gate locks. We hid the Ranger Cabin key near the old embers before running.',
  },
  {
    title: 'Cave Etching',
    text: 'If a scream echoes ahead of you between the trunks, sprint sideways — it already knows where you were walking.',
  },
  {
    title: 'Surveyor Memo',
    text: 'Stay within earshot of your team. When one falls in the dark, thirty seconds is all the forest gives you to pull them back.',
  },
];

function addCabinColliders(
  colliders: CircleCollider[],
  cabin: CabinData,
): void {
  const hw = cabin.width / 2;
  const hd = cabin.depth / 2;
  const cos = Math.cos(cabin.rotationY);
  const sin = Math.sin(cabin.rotationY);

  const toWorld = (lx: number, lz: number) => ({
    x: cabin.x + lx * cos - lz * sin,
    z: cabin.z + lx * sin + lz * cos,
  });

  // Back wall solid posts
  for (let lx = -hw; lx <= hw; lx += 1.4) {
    const p = toWorld(lx, -hd);
    colliders.push({
      id: `${cabin.id}_bw_${lx.toFixed(1)}`,
      x: p.x,
      z: p.z,
      radius: 0.72,
      height: 3.4,
      kind: 'cabin_wall',
    });
  }
  // Side walls
  for (let lz = -hd + 1.2; lz <= hd - 1.2; lz += 1.4) {
    const pL = toWorld(-hw, lz);
    const pR = toWorld(hw, lz);
    colliders.push(
      {
        id: `${cabin.id}_lw_${lz.toFixed(1)}`,
        x: pL.x,
        z: pL.z,
        radius: 0.72,
        height: 3.4,
        kind: 'cabin_wall',
      },
      {
        id: `${cabin.id}_rw_${lz.toFixed(1)}`,
        x: pR.x,
        z: pR.z,
        radius: 0.72,
        height: 3.4,
        kind: 'cabin_wall',
      },
    );
  }
  // Front wall with wide center doorway (|lx| < 1.35 is open!)
  for (let lx = -hw; lx <= hw; lx += 1.2) {
    if (Math.abs(lx) < 1.35) continue;
    const p = toWorld(lx, hd);
    colliders.push({
      id: `${cabin.id}_fw_${lx.toFixed(1)}`,
      x: p.x,
      z: p.z,
      radius: 0.7,
      height: 3.4,
      kind: 'cabin_wall',
    });
  }
}

export function generateWorld(seed: number, mode: GameMode = 'solo'): WorldLayout {
  const rng = createRng(seed);

  const cabins: CabinData[] = [
    {
      id: 'ranger_cabin',
      name: 'Locked Ranger Cabin',
      x: 0,
      z: -24,
      rotationY: 0,
      width: 8.2,
      depth: 7.0,
      locked: true,
    },
    {
      id: 'lumber_cabin',
      name: 'West Timber Shack',
      x: -42,
      z: 18,
      rotationY: 0.55,
      width: 6.8,
      depth: 6.0,
      locked: false,
    },
    {
      id: 'lookout_cabin',
      name: 'East Watch Cabin',
      x: 45,
      z: 22,
      rotationY: -0.6,
      width: 7.0,
      depth: 6.2,
      locked: false,
    },
  ];

  const caves: CaveData[] = [
    { id: 'cave_nw', name: 'Whispering Hollow Cave', x: -46, z: -44, rotationY: 0.85 },
    { id: 'cave_e', name: 'Blackstone Cavern', x: 54, z: -18, rotationY: -1.2 },
  ];

  const campsites: CampsiteData[] = [
    { id: 'camp_s', name: 'Abandoned Scout Camp', x: -22, z: 34, rotationY: 0.4 },
    { id: 'camp_ne', name: 'Ashwood Camp', x: 28, z: -42, rotationY: -0.7 },
    { id: 'camp_w', name: 'Sunken Camp', x: -58, z: -6, rotationY: 1.1 },
  ];

  const waterStations: WaterStationData[] = [
    { id: 'ws_clearing', x: -11, z: -8, cooldownUntil: 0 },
    { id: 'ws_east', x: 31, z: 6, cooldownUntil: 0 },
    { id: 'ws_west', x: -34, z: -22, cooldownUntil: 0 },
    { id: 'ws_south', x: 14, z: 46, cooldownUntil: 0 },
  ];

  const allGeneratorSpots: Omit<GeneratorData, 'activated' | 'progress'>[] = [
    { id: 'gen_ranger', label: 'Ranger Cabin Generator', x: 5.8, z: -26 },
    { id: 'gen_west', label: 'West Trail Generator', x: -36, z: 10 },
    { id: 'gen_east', label: 'East Ridge Generator', x: 40, z: -12 },
    { id: 'gen_north', label: 'Hollow Generator', x: -20, z: -56 },
  ];

  // Shuffle generator spots deterministically per seed so each match feels fresh
  const shuffledGens = [...allGeneratorSpots].sort(() => rng() - 0.5);
  const requiredGenerators = mode === 'multiplayer' ? 3 : 2;
  const generators: GeneratorData[] = shuffledGens.slice(0, requiredGenerators).map((g) => ({
    ...g,
    activated: false,
    progress: 0,
  }));

  const shrines = [
    { id: 'shrine_ne', x: 58, z: -52, color: 0x38bdf8 },
    { id: 'shrine_sw', x: -62, z: 42, color: 0xa855f7 },
  ];

  // Key spawn randomized among 4 creepy locations
  const keySpots = [
    { x: -21, z: 35.5, label: 'Cabin Key (Scout Camp)' },
    { x: 52, z: -17, label: 'Cabin Key (Blackstone Cave)' },
    { x: -41, z: 18, label: 'Cabin Key (Timber Shack)' },
    { x: 29, z: -41, label: 'Cabin Key (Ashwood Camp)' },
  ];
  const chosenKey = keySpots[Math.floor(rng() * keySpots.length)];

  const noteSpots = [
    { x: 0, z: -24.5 }, // Inside Ranger Cabin (accessible once unlocked!)
    { x: -45, z: -43 },
    { x: 45, z: 22 },
    { x: -23, z: 33 },
    { x: 57, z: -50 },
  ].sort(() => rng() - 0.5);

  const requiredNotes = 3;
  const requireRelic = rng() > 0.4;

  const items: CollectibleItem[] = [
    {
      id: 'cabin_key',
      kind: 'key',
      label: chosenKey.label,
      x: chosenKey.x,
      y: groundHeightAt(chosenKey.x, chosenKey.z) + 0.45,
      z: chosenKey.z,
      collected: false,
    },
  ];

  const shuffledLore = [...LORE_NOTES].sort(() => rng() - 0.5);
  for (let i = 0; i < requiredNotes; i++) {
    const pos = noteSpots[i];
    const lore = shuffledLore[i % shuffledLore.length];
    items.push({
      id: `note_${i}`,
      kind: 'note',
      label: lore.title,
      loreText: lore.text,
      x: pos.x,
      y: groundHeightAt(pos.x, pos.z) + 0.5,
      z: pos.z,
      collected: false,
    });
  }

  if (requireRelic) {
    const shrine = shrines[Math.floor(rng() * shrines.length)];
    items.push({
      id: 'spirit_relic',
      kind: 'rune_relic',
      label: 'Luminous Forest Ward',
      x: shrine.x,
      y: groundHeightAt(shrine.x, shrine.z) + 0.85,
      z: shrine.z,
      collected: false,
    });
  }

  // Water bottles scattered across trails and landmarks
  const bottleLocations = [
    { x: 6, z: 2 },
    { x: -16, z: 14 },
    { x: 22, z: -16 },
    { x: -28, z: -34 },
    { x: 44, z: 21 },
    { x: -42, z: 19 },
    { x: 16, z: -48 },
    { x: -56, z: -5 },
    { x: 4, z: -60 },
    { x: -8, z: 42 },
  ];
  bottleLocations.forEach((loc, idx) => {
    items.push({
      id: `bottle_${idx}`,
      kind: 'water_bottle',
      label: 'Spring Water Bottle (+35)',
      x: loc.x,
      y: groundHeightAt(loc.x, loc.z) + 0.35,
      z: loc.z,
      collected: false,
    });
  });

  // Old curved pathways connecting spawn -> landmarks -> exit
  const trailPoints: TrailNode[] = [
    { x: 0, z: 14 },
    { x: 0, z: 4 },
    { x: 0, z: -10 },
    { x: -4, z: -20 },
    { x: -11, z: -34 },
    { x: -4, z: -52 },
    { x: 0, z: -72 },
    // West spur
    { x: -12, z: 12 },
    { x: -28, z: 18 },
    { x: -40, z: 18 },
    // East spur
    { x: 16, z: 6 },
    { x: 32, z: 14 },
    { x: 44, z: 22 },
  ];

  // Broken fence segments along old pathways
  const fences: FenceSegment[] = [
    { x: -6, z: -6, rotationY: 0.15, broken: false },
    { x: -6.5, z: -10.5, rotationY: 0.2, broken: true },
    { x: 6.2, z: -8, rotationY: -0.1, broken: false },
    { x: 6.5, z: -13, rotationY: -0.25, broken: true },
    { x: -18, z: 12, rotationY: 1.4, broken: true },
    { x: 24, z: 10, rotationY: 1.2, broken: false },
    { x: -7, z: -62, rotationY: 0.08, broken: false },
    { x: 7, z: -62, rotationY: -0.08, broken: true },
  ];

  const colliders: CircleCollider[] = [];
  for (const cabin of cabins) {
    addCabinColliders(colliders, cabin);
  }
  for (const ws of waterStations) {
    colliders.push({
      id: `col_${ws.id}`,
      x: ws.x,
      z: ws.z,
      radius: 1.05,
      height: 1.8,
      kind: 'station',
    });
  }
  for (const gen of generators) {
    colliders.push({
      id: `col_${gen.id}`,
      x: gen.x,
      z: gen.z,
      radius: 0.95,
      height: 1.6,
      kind: 'prop',
    });
  }
  for (const cave of caves) {
    // Side pillars of cave archway, leaving center entrance clear
    const cos = Math.cos(cave.rotationY);
    const sin = Math.sin(cave.rotationY);
    colliders.push(
      {
        id: `${cave.id}_p1`,
        x: cave.x - 3.2 * cos,
        z: cave.z - 3.2 * sin,
        radius: 1.8,
        height: 4.5,
        kind: 'rock',
      },
      {
        id: `${cave.id}_p2`,
        x: cave.x + 3.2 * cos,
        z: cave.z + 3.2 * sin,
        radius: 1.8,
        height: 4.5,
        kind: 'rock',
      },
    );
  }

  // Keep spawn & landmark clearings unobstructed
  const isClearZone = (x: number, z: number, minPad = 5.5): boolean => {
    if (Math.hypot(x - 0, z - 8) < 7.5) return true; // Spawn clearing
    if (Math.hypot(x - 0, z - 0) < 6.5) return true;
    if (Math.hypot(x, z + 24) < 7.8) return true; // Ranger cabin
    if (Math.hypot(x, z + 74) < 7.5) return true; // Exit gate
    if (Math.abs(x) < 3.6 && z > -74 && z < 16) return true; // Central vista path!
    for (const c of cabins) if (Math.hypot(x - c.x, z - c.z) < 7.2) return true;
    for (const c of caves) if (Math.hypot(x - c.x, z - c.z) < 7.0) return true;
    for (const c of campsites) if (Math.hypot(x - c.x, z - c.z) < 6.2) return true;
    for (const w of waterStations) if (Math.hypot(x - w.x, z - w.z) < minPad) return true;
    for (const g of generators) if (Math.hypot(x - g.x, z - g.z) < minPad) return true;
    for (const s of shrines) if (Math.hypot(x - s.x, z - s.z) < minPad) return true;
    return false;
  };

  // Generate ~360 tall pine & dead twisted trees across the forest + dense perimeter ring
  const trees: TreeInstanceData[] = [];
  const treeColors = [0x1c2f24, 0x16261d, 0x223529, 0x18221e];
  let attempts = 0;
  while (trees.length < 340 && attempts < 2400) {
    attempts++;
    const angle = rng() * Math.PI * 2;
    const isPerimeter = trees.length >= 250;
    const r = isPerimeter
      ? 80 + rng() * 34
      : 10 + Math.sqrt(rng()) * 72;
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;
    if (!isPerimeter && isClearZone(x, z)) continue;

    // Avoid overlapping existing trees too closely
    let tooClose = false;
    for (let i = Math.max(0, trees.length - 40); i < trees.length; i++) {
      if (Math.hypot(x - trees[i].x, z - trees[i].z) < 3.6) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    const scale = 0.85 + rng() * 0.65;
    const variant = rng() < 0.16 ? 'dead' : 'pine';
    trees.push({
      x,
      y: groundHeightAt(x, z),
      z,
      scale,
      rotationY: rng() * Math.PI * 2,
      variant,
      tint: treeColors[Math.floor(rng() * treeColors.length)],
    });

    if (r < WORLD_RADIUS + 4) {
      colliders.push({
        id: `tree_${trees.length}`,
        x,
        z,
        radius: 0.55 * scale,
        height: 14 * scale,
        kind: 'tree',
      });
    }
  }

  // Mossy boulders & rocky outcrops
  const rocks: RockInstanceData[] = [];
  for (let i = 0; i < 68; i++) {
    const angle = rng() * Math.PI * 2;
    const r = 14 + rng() * 78;
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;
    if (isClearZone(x, z, 4.5)) continue;
    const sx = 0.8 + rng() * 1.9;
    const sy = 0.6 + rng() * 1.4;
    const sz = 0.8 + rng() * 1.8;
    rocks.push({
      x,
      y: groundHeightAt(x, z),
      z,
      scaleX: sx,
      scaleY: sy,
      scaleZ: sz,
      rotationY: rng() * Math.PI * 2,
    });
    if (r < WORLD_RADIUS) {
      colliders.push({
        id: `rock_${i}`,
        x,
        z,
        radius: Math.max(sx, sz) * 0.72,
        height: sy * 1.4,
        kind: 'rock',
      });
    }
  }

  return {
    seed,
    worldRadius: WORLD_RADIUS,
    spawn: { x: 0, y: groundHeightAt(0, 8), z: 8 },
    exitGate: { x: 0, z: -74, unlocked: false },
    cabins,
    caves,
    campsites,
    waterStations,
    generators,
    items,
    fences,
    trailPoints,
    trees,
    rocks,
    colliders,
    shrines,
    requiredGenerators,
    requiredNotes,
    requireRelic,
  };
}

export function resolveCircleCollisions(
  x: number,
  z: number,
  actorRadius: number,
  colliders: CircleCollider[],
  worldRadius = WORLD_RADIUS,
  cabinUnlocked = false,
): { x: number; z: number } {
  let rx = x;
  let rz = z;

  // Keep inside natural forest perimeter
  const dist = Math.hypot(rx, rz);
  const maxR = worldRadius - actorRadius;
  if (dist > maxR && dist > 0.0001) {
    const s = maxR / dist;
    rx *= s;
    rz *= s;
  }

  // Blocked locked Ranger Cabin doorway at (0, -20.5) until key unlocks it
  if (!cabinUnlocked) {
    const dxDoor = rx - 0;
    const dzDoor = rz - (-20.5);
    const doorDist = Math.hypot(dxDoor, dzDoor);
    const minDoor = actorRadius + 1.35;
    if (doorDist < minDoor) {
      if (doorDist > 0.0001) {
        rx += (dxDoor / doorDist) * (minDoor - doorDist);
        rz += (dzDoor / doorDist) * (minDoor - doorDist);
      } else {
        rz += minDoor;
      }
    }
  }

  // Two relaxation passes for smooth sliding into corners
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      const dx = rx - c.x;
      const dz = rz - c.z;
      const minDist = actorRadius + c.radius;
      const distSq = dx * dx + dz * dz;
      if (distSq < minDist * minDist) {
        const d = Math.sqrt(distSq);
        if (d > 0.0001) {
          const push = minDist - d;
          rx += (dx / d) * push;
          rz += (dz / d) * push;
        } else {
          rz += minDist;
        }
      }
    }
  }

  return { x: rx, z: rz };
}

export function computeObjectives(
  layout: WorldLayout,
  hasKey: boolean,
  cabinUnlocked: boolean,
  exitUnlocked: boolean,
): ObjectiveState[] {
  const genDone = layout.generators.filter((g) => g.activated).length;
  const notesDone = layout.items.filter((i) => i.kind === 'note' && i.collected).length;
  const relicItem = layout.items.find((i) => i.kind === 'rune_relic');

  const list: ObjectiveState[] = [
    {
      id: 'obj_key',
      title: cabinUnlocked ? 'Ranger Cabin Unlocked' : hasKey ? 'Unlock Ranger Cabin (North Trail)' : 'Find the Cabin Key',
      current: cabinUnlocked || hasKey ? 1 : 0,
      target: 1,
      completed: cabinUnlocked,
    },
    {
      id: 'obj_gens',
      title: 'Activate Emergency Generators',
      current: genDone,
      target: layout.requiredGenerators,
      completed: genDone >= layout.requiredGenerators,
    },
    {
      id: 'obj_notes',
      title: 'Recover Mysterious Notes',
      current: notesDone,
      target: layout.requiredNotes,
      completed: notesDone >= layout.requiredNotes,
    },
  ];

  if (layout.requireRelic && relicItem) {
    list.push({
      id: 'obj_relic',
      title: 'Claim Luminous Forest Ward',
      current: relicItem.collected ? 1 : 0,
      target: 1,
      completed: relicItem.collected,
    });
  }

  list.push({
    id: 'obj_exit',
    title: exitUnlocked ? 'Escape at North Forest Gate' : 'Power Gate by Completing Objectives',
    current: 0,
    target: 1,
    completed: false,
  });

  return list;
}

export function areCoreObjectivesComplete(
  layout: WorldLayout,
  cabinUnlocked: boolean,
): boolean {
  const genDone = layout.generators.filter((g) => g.activated).length;
  const notesDone = layout.items.filter((i) => i.kind === 'note' && i.collected).length;
  const relicItem = layout.items.find((i) => i.kind === 'rune_relic');
  const relicOk = !layout.requireRelic || !relicItem || relicItem.collected;
  return cabinUnlocked && genDone >= layout.requiredGenerators && notesDone >= layout.requiredNotes && relicOk;
}

export function createInitialGhosts(seed: number): GhostState[] {
  const rng = createRng(seed + 99);
  const defs: { archetype: GhostArchetype; name: string; x: number; z: number; speed: number }[] = [
    { archetype: 'fast', name: 'Swift Stalker', x: -24, z: -32, speed: 6.9 },
    { archetype: 'shadow', name: 'Tree Shadow', x: 34, z: -18, speed: 5.1 },
    { archetype: 'screamer', name: 'Banshee Screamer', x: -38, z: 28, speed: 6.4 },
    { archetype: 'hunter', name: 'Antlered Hunter', x: 26, z: -56, speed: 5.6 },
  ];

  return defs.map((d, i) => ({
    id: `ghost_${i}`,
    archetype: d.archetype,
    name: d.name,
    x: d.x,
    y: groundHeightAt(d.x, d.z),
    z: d.z,
    yaw: rng() * Math.PI * 2,
    behavior: 'wander',
    targetPlayerId: null,
    stateTimer: 2 + rng() * 4,
    retreatTimer: 0,
    telegraphTimer: 0,
    soakLevel: 0,
    investigateX: d.x,
    investigateZ: d.z,
    wanderAngle: rng() * Math.PI * 2,
    baseSpeed: d.speed,
  }));
}

export function applyWaterSprayToGhosts(
  player: PlayerState,
  ghosts: GhostState[],
  dt: number,
): { repelledIds: string[] } {
  if (!player.spraying || player.water <= 0 || player.healthState !== 'alive') {
    return { repelledIds: [] };
  }

  const fwdX = -Math.sin(player.yaw);
  const fwdZ = -Math.cos(player.yaw);
  const repelledIds: string[] = [];

  for (const ghost of ghosts) {
    if (ghost.behavior === 'retreat') continue;
    const dx = ghost.x - player.x;
    const dz = ghost.z - player.z;
    const dist = Math.hypot(dx, dz);
    if (dist > WATER_SPRAY_RANGE || dist < 0.01) continue;

    const dot = (dx / dist) * fwdX + (dz / dist) * fwdZ;
    // Wide mist cone (cos ~ 0.84 -> ~32 deg half-angle)
    if (dot >= 0.82) {
      ghost.soakLevel += dt * 3.2;
      if (ghost.soakLevel >= 0.65) {
        ghost.behavior = 'retreat';
        ghost.retreatTimer = 4.8;
        ghost.telegraphTimer = 0;
        ghost.soakLevel = 0;
        ghost.targetPlayerId = player.id;
        repelledIds.push(ghost.id);
      }
    }
  }

  return { repelledIds };
}

export function stepGhostAI(
  ghost: GhostState,
  players: PlayerState[],
  colliders: CircleCollider[],
  elapsedSeconds: number,
  dt: number,
  rng: () => number,
  noiseSource?: { x: number; z: number } | null,
): { caughtPlayerId: string | null; screamerAppeared: boolean } {
  const alivePlayers = players.filter((p) => p.healthState === 'alive');
  let caughtPlayerId: string | null = null;
  let screamerAppeared = false;

  // Difficulty ramps smoothly after opening 10s grace window
  const ramp = 1 + Math.min(0.38, Math.max(0, elapsedSeconds - 10) * 0.0022);
  ghost.soakLevel = Math.max(0, ghost.soakLevel - dt * 0.45);

  if (ghost.behavior === 'retreat') {
    ghost.retreatTimer -= dt;
    const threat = players.find((p) => p.id === ghost.targetPlayerId) || alivePlayers[0];
    if (threat) {
      const awayX = ghost.x - threat.x;
      const awayZ = ghost.z - threat.z;
      const len = Math.hypot(awayX, awayZ) || 1;
      const speed = ghost.baseSpeed * 1.45;
      ghost.x += (awayX / len) * speed * dt;
      ghost.z += (awayZ / len) * speed * dt;
      ghost.yaw = Math.atan2(-(awayX / len), -(awayZ / len));
    }
    if (ghost.retreatTimer <= 0) {
      ghost.behavior = 'wander';
      ghost.stateTimer = 2.5;
    }
    const resolved = resolveCircleCollisions(ghost.x, ghost.z, 0.55, colliders, WORLD_RADIUS, true);
    ghost.x = resolved.x;
    ghost.z = resolved.z;
    ghost.y = groundHeightAt(ghost.x, ghost.z);
    return { caughtPlayerId: null, screamerAppeared: false };
  }

  // Find nearest alive target
  let nearest: PlayerState | null = null;
  let nearestDist = Infinity;
  for (const p of alivePlayers) {
    const d = Math.hypot(p.x - ghost.x, p.z - ghost.z);
    if (d < nearestDist) {
      nearestDist = d;
      nearest = p;
    }
  }

  // Hearing check (sprinting, spraying, or active noise source)
  if (noiseSource && ghost.behavior === 'wander') {
    const nd = Math.hypot(noiseSource.x - ghost.x, noiseSource.z - ghost.z);
    if (nd < 38 * ramp) {
      ghost.behavior = 'investigate';
      ghost.investigateX = noiseSource.x;
      ghost.investigateZ = noiseSource.z;
      ghost.stateTimer = 5;
    }
  }

  if (nearest && ghost.behavior === 'wander') {
    const hearRange = nearest.sprinting ? 30 : nearest.spraying ? 24 : 11;
    const sightRange =
      ghost.archetype === 'hunter'
        ? 46 * ramp
        : ghost.archetype === 'shadow'
          ? 34 * ramp
          : 26 * ramp;
    if (nearestDist < sightRange || nearestDist < hearRange) {
      if (ghost.archetype === 'screamer' && nearestDist > 12) {
        // Screamer teleports into trees ahead of player with a telegraph!
        const aheadAngle = nearest.yaw + (rng() - 0.5) * 0.9;
        const tx = nearest.x - Math.sin(aheadAngle) * 14;
        const tz = nearest.z - Math.cos(aheadAngle) * 14;
        const safe = resolveCircleCollisions(tx, tz, 0.6, colliders, WORLD_RADIUS, true);
        ghost.x = safe.x;
        ghost.z = safe.z;
        ghost.behavior = 'telegraph';
        ghost.telegraphTimer = 0.7;
        ghost.targetPlayerId = nearest.id;
        screamerAppeared = true;
      } else {
        ghost.behavior = 'chase';
        ghost.targetPlayerId = nearest.id;
      }
    }
  }

  let moveSpeed = ghost.baseSpeed * 0.42 * ramp;
  let dirX = Math.sin(ghost.wanderAngle);
  let dirZ = Math.cos(ghost.wanderAngle);

  if (ghost.behavior === 'telegraph') {
    ghost.telegraphTimer -= dt;
    if (nearest) {
      ghost.yaw = Math.atan2(-(nearest.x - ghost.x), -(nearest.z - ghost.z));
    }
    moveSpeed = 0;
    if (ghost.telegraphTimer <= 0) {
      ghost.behavior = 'chase';
    }
  } else if (ghost.behavior === 'chase' && nearest) {
    ghost.targetPlayerId = nearest.id;
    const dx = nearest.x - ghost.x;
    const dz = nearest.z - ghost.z;
    const d = Math.hypot(dx, dz) || 1;
    dirX = dx / d;
    dirZ = dz / d;

    // Shadow ghost pauses / stalks slowly if the player is looking straight at it from > 5m
    if (ghost.archetype === 'shadow' && d > 5.5) {
      const lookX = -Math.sin(nearest.yaw);
      const lookZ = -Math.cos(nearest.yaw);
      const toGhostDot = ((-dx / d) * lookX) + ((-dz / d) * lookZ);
      moveSpeed = toGhostDot > 0.76 ? ghost.baseSpeed * 0.16 : ghost.baseSpeed * 1.15 * ramp;
    } else if (ghost.archetype === 'fast') {
      // Fast ghost weaves slightly while sprinting
      const weave = Math.sin(elapsedSeconds * 5.2 + ghost.x * 0.2) * 0.28;
      const wx = dirX * Math.cos(weave) - dirZ * Math.sin(weave);
      const wz = dirX * Math.sin(weave) + dirZ * Math.cos(weave);
      dirX = wx;
      dirZ = wz;
      moveSpeed = ghost.baseSpeed * ramp;
    } else {
      moveSpeed = ghost.baseSpeed * ramp;
    }

    // Drop chase if player escapes far away (except Hunter)
    const maxChase = ghost.archetype === 'hunter' ? 68 : 38;
    if (d > maxChase) {
      ghost.behavior = 'wander';
      ghost.targetPlayerId = null;
    }
  } else if (ghost.behavior === 'investigate') {
    ghost.stateTimer -= dt;
    const dx = ghost.investigateX - ghost.x;
    const dz = ghost.investigateZ - ghost.z;
    const d = Math.hypot(dx, dz);
    if (d > 1.5) {
      dirX = dx / d;
      dirZ = dz / d;
      moveSpeed = ghost.baseSpeed * 0.72 * ramp;
    } else {
      moveSpeed = 0;
    }
    if (ghost.stateTimer <= 0 || d <= 1.5) {
      ghost.behavior = 'wander';
      ghost.stateTimer = 3;
    }
  } else {
    ghost.stateTimer -= dt;
    if (ghost.stateTimer <= 0) {
      ghost.wanderAngle += (rng() - 0.5) * 2.2;
      ghost.stateTimer = 2.5 + rng() * 3.5;
    }
  }

  // Obstacle steering: probe slightly ahead and deflect around trees/walls
  if (moveSpeed > 0.01) {
    const probeX = ghost.x + dirX * 1.6;
    const probeZ = ghost.z + dirZ * 1.6;
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      const pdx = probeX - c.x;
      const pdz = probeZ - c.z;
      const avoidR = c.radius + 1.1;
      if (pdx * pdx + pdz * pdz < avoidR * avoidR) {
        // Tangent steer around obstacle
        const cross = dirX * (c.z - ghost.z) - dirZ * (c.x - ghost.x);
        const sign = cross >= 0 ? 1 : -1;
        const tx = -dirZ * sign;
        const tz = dirX * sign;
        dirX = dirX * 0.35 + tx * 0.85;
        dirZ = dirZ * 0.35 + tz * 0.85;
        const l = Math.hypot(dirX, dirZ) || 1;
        dirX /= l;
        dirZ /= l;
        break;
      }
    }

    ghost.x += dirX * moveSpeed * dt;
    ghost.z += dirZ * moveSpeed * dt;
    ghost.yaw = Math.atan2(-dirX, -dirZ);
  }

  const resolved = resolveCircleCollisions(ghost.x, ghost.z, 0.55, colliders, WORLD_RADIUS, true);
  ghost.x = resolved.x;
  ghost.z = resolved.z;
  ghost.y = groundHeightAt(ghost.x, ghost.z);

  // Catch check (respects opening 6s safety grace & post-revive protection)
  if (elapsedSeconds > 6 && nearest && ghost.behavior !== 'telegraph') {
    const catchDist = Math.hypot(nearest.x - ghost.x, nearest.z - ghost.z);
    const now = Date.now();
    if (catchDist < 1.55 && now >= nearest.invulnerableUntil) {
      caughtPlayerId = nearest.id;
    }
  }

  return { caughtPlayerId, screamerAppeared };
}

export function stepTeamReviveAndDowned(
  players: PlayerState[],
  reviveHolds: Map<string, boolean>,
  dt: number,
  nowMs = Date.now(),
): {
  revivedIds: string[];
  eliminatedIds: string[];
  allEliminated: boolean;
} {
  const revivedIds: string[] = [];
  const eliminatedIds: string[] = [];

  const aliveCount = players.filter((p) => p.healthState === 'alive').length;

  for (const downed of players) {
    if (downed.healthState !== 'downed') continue;

    // Find alive teammates within REVIVE_RANGE holding E
    let activeRevivers = 0;
    let reviverName: string | null = null;
    for (const helper of players) {
      if (helper.id === downed.id || helper.healthState !== 'alive') continue;
      if (!reviveHolds.get(helper.id)) continue;
      const d = Math.hypot(helper.x - downed.x, helper.z - downed.z);
      if (d <= REVIVE_RANGE) {
        activeRevivers++;
        reviverName = helper.name;
      }
    }

    if (activeRevivers > 0) {
      // Pause downed bleedout while actively reviving!
      downed.revivedBy = reviverName;
      downed.reviveProgress = Math.min(1, downed.reviveProgress + (dt * activeRevivers) / REVIVE_DURATION);
      if (downed.reviveProgress >= 1) {
        downed.healthState = 'alive';
        downed.downedTimer = 0;
        downed.reviveProgress = 0;
        downed.revivedBy = null;
        downed.water = Math.max(downed.water, 30);
        downed.invulnerableUntil = nowMs + POST_REVIVE_INVULN_MS;
        revivedIds.push(downed.id);
      }
    } else {
      downed.revivedBy = null;
      downed.reviveProgress = Math.max(0, downed.reviveProgress - dt * 0.35);
      // If no alive teammates remain, bleedout accelerates (4x) so team doesn't stall
      const bleedMultiplier = aliveCount === 0 ? 4 : 1;
      downed.downedTimer = Math.max(0, downed.downedTimer - dt * bleedMultiplier);
      if (downed.downedTimer <= 0) {
        downed.healthState = 'eliminated';
        downed.reviveProgress = 0;
        eliminatedIds.push(downed.id);
      }
    }
  }

  const allEliminated =
    players.length > 0 && players.every((p) => p.healthState === 'eliminated');

  return { revivedIds, eliminatedIds, allEliminated };
}

export function shareWaterBetweenPlayers(
  giver: PlayerState,
  receiver: PlayerState,
  amount = WATER_SHARE_AMOUNT,
): boolean {
  if (giver.id === receiver.id) return false;
  if (giver.healthState !== 'alive' || receiver.healthState !== 'alive') return false;
  if (giver.water < amount + 5) return false;
  if (receiver.water >= receiver.maxWater) return false;
  const dist = Math.hypot(giver.x - receiver.x, giver.z - receiver.z);
  if (dist > WATER_SHARE_RANGE) return false;

  const actual = Math.min(amount, receiver.maxWater - receiver.water);
  giver.water -= actual;
  receiver.water += actual;
  return actual > 0;
}
