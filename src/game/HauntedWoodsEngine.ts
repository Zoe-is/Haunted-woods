import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { HorrorAudioEngine } from './audio.ts';
import { createProceduralMaterials, type ProceduralMaterialSet } from './materials.ts';
import {
  createCabinMesh,
  createCampsiteMesh,
  createCaveMesh,
  createExitGateMesh,
  createFirstPersonSprayer,
  createGeneratorMesh,
  createGhostRig,
  createSurvivorRig,
  createWaterStationMesh,
} from './models.ts';
import type {
  CameraMode,
  GameMode,
  GamePhase,
  GameSettings,
  GhostState,
  HudSnapshot,
  PlayerState,
  RoomStatePayload,
  WorldLayout,
} from './types.ts';
import {
  applyWaterSprayToGhosts,
  areCoreObjectivesComplete,
  computeObjectives,
  createInitialGhosts,
  createRng,
  DOWNED_DURATION,
  generateWorld,
  groundHeightAt,
  PLAYER_RADIUS,
  resolveCircleCollisions,
  REVIVE_RANGE,
  stepGhostAI,
  WATER_SHARE_RANGE,
  WATER_SPRAY_DRAIN_PER_SEC,
  WORLD_RADIUS,
} from './worldGen.ts';

// Pre-allocated scratch math objects (Zero-GC render loop)
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _vec3C = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _color = new THREE.Color();

interface WaterParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

interface SporeParticle {
  x: number;
  y: number;
  z: number;
  phase: number;
  speed: number;
}

export interface EngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onPhaseChange: (phase: GamePhase) => void;
  onSendMultiplayerInput: (input: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    spraying: boolean;
    sprinting: boolean;
    holdingRevive: boolean;
  }) => void;
  onSendInteract: (targetKind: string, targetId: string) => void;
  onSendShareWater: (targetPlayerId: string) => void;
}

export class HauntedWoodsEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private materials: ProceduralMaterialSet;
  private audio = new HorrorAudioEngine();

  private worldGroup = new THREE.Group();
  private actorsGroup = new THREE.Group();
  private layout: WorldLayout;
  private rng = createRng(1001);

  private phase: GamePhase = 'title';
  private mode: GameMode = 'solo';
  private settings: GameSettings = {
    cameraMode: 'first-person',
    mouseSensitivity: 0.0022,
    masterVolume: 0.7,
    muted: false,
    fov: 72,
  };

  // Local player simulation state
  private localPlayerId = 'local';
  private localPlayer: PlayerState;
  private vy = 0;
  private grounded = true;
  private coyoteTimer = 0;
  private walkDistance = 0;
  private ghosts: GhostState[] = [];
  private cabinUnlocked = false;
  private exitUnlocked = false;
  private elapsedSeconds = 0;
  private ghostsRepelled = 0;
  private outcomeReason = '';
  private activeLoreNote: { title: string; text: string; until: number } | null = null;
  private jumpscareTimer = 0;
  private jumpscareGhostIdx = 0;
  private trauma = 0;
  private pointerLocked = false;
  private draggingLook = false;
  private lastDragX = 0;
  private lastDragY = 0;

  // Multiplayer synchronized state
  private remoteSurvivors = new Map<
    string,
    {
      rig: ReturnType<typeof createSurvivorRig>;
      targetX: number;
      targetY: number;
      targetZ: number;
      targetYaw: number;
      state: PlayerState;
    }
  >();
  private lastRoomState: RoomStatePayload | null = null;
  private lastNetSend = 0;
  private lastProcessedEventTs = 0;

  // Scene visual handles
  private localRig: ReturnType<typeof createSurvivorRig>;
  private fpSprayer: ReturnType<typeof createFirstPersonSprayer>;
  private fpHeadlamp: THREE.SpotLight;
  private ghostRigs: ReturnType<typeof createGhostRig>[] = [];
  private cabinRefs: ReturnType<typeof createCabinMesh>[] = [];
  private generatorRefs: { id: string; mesh: ReturnType<typeof createGeneratorMesh> }[] = [];
  private itemMeshes = new Map<string, THREE.Object3D>();
  private exitGateRef: ReturnType<typeof createExitGateMesh> | null = null;
  private rattlingProps: { mesh: THREE.Object3D; baseX: number; baseZ: number }[] = [];
  private flickeringLights: { light: THREE.PointLight; baseIntensity: number; seed: number }[] = [];

  // Pooled particle buffers
  private waterInstanced: THREE.InstancedMesh;
  private waterPool: WaterParticle[] = [];
  private waterCursor = 0;
  private sporeInstanced: THREE.InstancedMesh;
  private spores: SporeParticle[] = [];

  // Input state
  private keys = new Set<string>();
  private mouseDown = false;
  private eJustPressed = false;
  private gJustPressed = false;
  private spaceBuffered = 0;

  // Loop management
  private frameId = 0;
  private disposed = false;
  private lastTime = performance.now();
  private lastHudEmit = 0;
  private hitstopTimer = 0;
  private camPosCurrent = new THREE.Vector3(0, 4, 18);
  private camLookCurrent = new THREE.Vector3(0, 2, -10);
  private resizeObserver: ResizeObserver;

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    this.isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x050911);
    this.scene.fog = new THREE.FogExp2(0x050911, 0.032);

    // Mandatory RoomEnvironment PMREM reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const aspect = (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(this.settings.fov, aspect, 0.12, 165);
    this.scene.add(this.camera);

    // Warm/Cool Night Forest Lighting Rig
    const hemi = new THREE.HemisphereLight(0x46638f, 0x0c140f, 0.68);
    this.scene.add(hemi);

    const moonKey = new THREE.DirectionalLight(0xa5c4f2, 0.95);
    moonKey.position.set(28, 48, 22);
    if (!this.isSoftwareGl) {
      moonKey.castShadow = true;
      moonKey.shadow.mapSize.set(1024, 1024);
      const d = 55;
      moonKey.shadow.camera.left = -d;
      moonKey.shadow.camera.right = d;
      moonKey.shadow.camera.top = d;
      moonKey.shadow.camera.bottom = -d;
      moonKey.shadow.camera.near = 2;
      moonKey.shadow.camera.far = 120;
      moonKey.shadow.bias = -0.0005;
      moonKey.shadow.normalBias = 0.02;
    }
    this.scene.add(moonKey);

    this.materials = createProceduralMaterials(this.renderer);
    this.scene.add(this.worldGroup);
    this.scene.add(this.actorsGroup);

    // Local Player Rig (visible in 3rd-person) + FP Sprayer (visible in 1st-person)
    this.localRig = createSurvivorRig('#38bdf8');
    this.actorsGroup.add(this.localRig.group);

    this.fpSprayer = createFirstPersonSprayer();
    this.camera.add(this.fpSprayer.group);
    this.fpHeadlamp = new THREE.SpotLight(0xfffbeb, 3.2, 42, Math.PI / 4.8, 0.52, 1.45);
    this.fpHeadlamp.position.set(0, 0.05, 0);
    this.fpHeadlamp.target.position.set(0, -0.2, -16);
    this.camera.add(this.fpHeadlamp);
    this.camera.add(this.fpHeadlamp.target);

    // Pooled Water Spray InstancedMesh (180 droplets)
    const dropGeo = new THREE.SphereGeometry(0.11, 7, 7);
    const dropMat = new THREE.MeshBasicMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.86,
    });
    this.waterInstanced = new THREE.InstancedMesh(dropGeo, dropMat, 180);
    this.waterInstanced.frustumCulled = false;
    for (let i = 0; i < 180; i++) {
      this.waterPool.push({ active: false, x: 0, y: -50, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.5 });
      _mat4.makeScale(0, 0, 0);
      this.waterInstanced.setMatrixAt(i, _mat4);
    }
    this.scene.add(this.waterInstanced);

    // Pooled Atmospheric Forest Mist/Spore Particles (120 motes)
    const sporeGeo = new THREE.SphereGeometry(0.04, 5, 5);
    const sporeMat = new THREE.MeshBasicMaterial({
      color: 0x93c5fd,
      transparent: true,
      opacity: 0.45,
    });
    this.sporeInstanced = new THREE.InstancedMesh(sporeGeo, sporeMat, 120);
    this.sporeInstanced.frustumCulled = false;
    for (let i = 0; i < 120; i++) {
      this.spores.push({
        x: (Math.random() - 0.5) * 90,
        y: 0.8 + Math.random() * 4.5,
        z: (Math.random() - 0.5) * 90,
        phase: Math.random() * Math.PI * 2,
        speed: 0.4 + Math.random() * 0.6,
      });
    }
    this.scene.add(this.sporeInstanced);

    // Build initial world for Title Screen live camera tour
    this.layout = generateWorld(202601, 'solo');
    this.localPlayer = this.createEmptyLocalPlayer();
    this.rebuildWorldMeshes();
    this.ghosts = createInitialGhosts(this.layout.seed);
    this.syncGhostRigs();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.startLoop();
  }

  private createEmptyLocalPlayer(): PlayerState {
    return {
      id: this.localPlayerId,
      name: 'Survivor',
      color: '#38bdf8',
      x: this.layout.spawn.x,
      y: this.layout.spawn.y,
      z: this.layout.spawn.z,
      yaw: 0,
      pitch: 0,
      water: 100,
      maxWater: 100,
      spraying: false,
      sprinting: false,
      healthState: 'alive',
      downedTimer: 0,
      maxDownedTimer: DOWNED_DURATION,
      reviveProgress: 0,
      revivedBy: null,
      invulnerableUntil: 0,
      hasKey: false,
      connected: true,
    };
  }

  private rebuildWorldMeshes(): void {
    // Dispose old children inside worldGroup cleanly
    while (this.worldGroup.children.length > 0) {
      const child = this.worldGroup.children.pop()!;
      this.worldGroup.remove(child);
    }
    this.cabinRefs = [];
    this.generatorRefs = [];
    this.itemMeshes.clear();
    this.rattlingProps = [];
    this.flickeringLights = [];

    // 1. Displaced Forest Terrain Mesh
    const terrainGeo = new THREE.PlaneGeometry(240, 240, 68, 68);
    terrainGeo.rotateX(-Math.PI / 2);
    const pos = terrainGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vz = pos.getZ(i);
      pos.setY(i, groundHeightAt(vx, vz));
    }
    terrainGeo.computeVertexNormals();
    const terrainMesh = new THREE.Mesh(terrainGeo, this.materials.forestGround);
    terrainMesh.receiveShadow = true;
    this.worldGroup.add(terrainMesh);

    // 2. Old Dirt Pathways (slightly elevated above ground to prevent Z-fighting)
    for (let i = 0; i < this.layout.trailPoints.length - 1; i++) {
      const a = this.layout.trailPoints[i];
      const b = this.layout.trailPoints[i + 1];
      const dist = Math.hypot(b.x - a.x, b.z - a.z);
      if (dist > 28) continue;
      const midX = (a.x + b.x) / 2;
      const midZ = (a.z + b.z) / 2;
      const seg = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.06, dist + 1.5), this.materials.trailDirt);
      seg.position.set(midX, groundHeightAt(midX, midZ) + 0.03, midZ);
      seg.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
      seg.receiveShadow = true;
      this.worldGroup.add(seg);
    }

    // 3. Instanced Tall Pine & Dead Twisted Trees
    const pineTrees = this.layout.trees.filter((t) => t.variant === 'pine');
    const deadTrees = this.layout.trees.filter((t) => t.variant === 'dead');

    if (pineTrees.length > 0) {
      const trunkGeo = new THREE.CylinderGeometry(0.24, 0.42, 6.2, 7);
      trunkGeo.translate(0, 3.1, 0);
      const tier1Geo = new THREE.ConeGeometry(2.35, 5.4, 7);
      tier1Geo.translate(0, 6.4, 0);
      const tier2Geo = new THREE.ConeGeometry(1.75, 4.6, 7);
      tier2Geo.translate(0, 9.5, 0);
      const tier3Geo = new THREE.ConeGeometry(1.1, 3.8, 7);
      tier3Geo.translate(0, 12.2, 0);

      const trunks = new THREE.InstancedMesh(trunkGeo, this.materials.bark, pineTrees.length);
      const foliage1 = new THREE.InstancedMesh(tier1Geo, this.materials.pineFoliage, pineTrees.length);
      const foliage2 = new THREE.InstancedMesh(tier2Geo, this.materials.pineFoliage, pineTrees.length);
      const foliage3 = new THREE.InstancedMesh(tier3Geo, this.materials.pineFoliage, pineTrees.length);
      trunks.castShadow = !this.isSoftwareGl;

      pineTrees.forEach((t, i) => {
        _euler.set(0, t.rotationY, 0);
        _quat.setFromEuler(_euler);
        _vec3A.set(t.x, t.y - 0.15, t.z);
        _vec3B.set(t.scale, t.scale, t.scale);
        _mat4.compose(_vec3A, _quat, _vec3B);
        trunks.setMatrixAt(i, _mat4);
        foliage1.setMatrixAt(i, _mat4);
        foliage2.setMatrixAt(i, _mat4);
        foliage3.setMatrixAt(i, _mat4);
        _color.setHex(t.tint);
        foliage1.setColorAt(i, _color);
        foliage2.setColorAt(i, _color);
        foliage3.setColorAt(i, _color);
      });
      trunks.computeBoundingSphere();
      foliage1.computeBoundingSphere();
      foliage2.computeBoundingSphere();
      foliage3.computeBoundingSphere();
      this.worldGroup.add(trunks, foliage1, foliage2, foliage3);
    }

    if (deadTrees.length > 0) {
      const deadTrunkGeo = new THREE.CylinderGeometry(0.16, 0.38, 7.2, 6);
      deadTrunkGeo.translate(0, 3.6, 0);
      const deadBranchGeo = new THREE.CylinderGeometry(0.06, 0.14, 3.1, 5);
      deadBranchGeo.rotateZ(0.85);
      deadBranchGeo.translate(1.1, 5.2, 0);
      const deadTrunks = new THREE.InstancedMesh(deadTrunkGeo, this.materials.bark, deadTrees.length);
      const deadBranches = new THREE.InstancedMesh(deadBranchGeo, this.materials.bark, deadTrees.length);
      deadTrees.forEach((t, i) => {
        _euler.set(0.05, t.rotationY, -0.04);
        _quat.setFromEuler(_euler);
        _vec3A.set(t.x, t.y - 0.15, t.z);
        _vec3B.set(t.scale, t.scale, t.scale);
        _mat4.compose(_vec3A, _quat, _vec3B);
        deadTrunks.setMatrixAt(i, _mat4);
        deadBranches.setMatrixAt(i, _mat4);
      });
      deadTrunks.computeBoundingSphere();
      deadBranches.computeBoundingSphere();
      this.worldGroup.add(deadTrunks, deadBranches);
    }

    // 4. Instanced Rocks & Thick Bushes
    if (this.layout.rocks.length > 0) {
      const rockGeo = new THREE.DodecahedronGeometry(1, 0);
      const rocksMesh = new THREE.InstancedMesh(rockGeo, this.materials.stone, this.layout.rocks.length);
      this.layout.rocks.forEach((r, i) => {
        _euler.set(0, r.rotationY, 0);
        _quat.setFromEuler(_euler);
        _vec3A.set(r.x, r.y + r.scaleY * 0.3, r.z);
        _vec3B.set(r.scaleX, r.scaleY, r.scaleZ);
        _mat4.compose(_vec3A, _quat, _vec3B);
        rocksMesh.setMatrixAt(i, _mat4);
      });
      rocksMesh.computeBoundingSphere();
      this.worldGroup.add(rocksMesh);
    }

    // Dense undergrowth bushes (InstancedMesh)
    const bushCount = 160;
    const bushGeo = new THREE.DodecahedronGeometry(0.75, 0);
    const bushMat = new THREE.MeshStandardMaterial({ color: 0x162b1c, roughness: 0.92 });
    const bushes = new THREE.InstancedMesh(bushGeo, bushMat, bushCount);
    const bushRng = createRng(this.layout.seed + 303);
    for (let i = 0; i < bushCount; i++) {
      const ang = bushRng() * Math.PI * 2;
      const rad = 10 + Math.sqrt(bushRng()) * 76;
      const bx = Math.cos(ang) * rad;
      const bz = Math.sin(ang) * rad;
      const bs = 0.65 + bushRng() * 0.9;
      _euler.set(0, bushRng() * Math.PI, 0);
      _quat.setFromEuler(_euler);
      _vec3A.set(bx, groundHeightAt(bx, bz) + bs * 0.35, bz);
      _vec3B.set(bs * 1.3, bs * 0.75, bs * 1.2);
      _mat4.compose(_vec3A, _quat, _vec3B);
      bushes.setMatrixAt(i, _mat4);
    }
    bushes.computeBoundingSphere();
    this.worldGroup.add(bushes);

    // 5. Cabins (including Locked Ranger Cabin)
    for (const cabin of this.layout.cabins) {
      const cRef = createCabinMesh(cabin, this.materials);
      cRef.group.position.set(cabin.x, groundHeightAt(cabin.x, cabin.z), cabin.z);
      this.worldGroup.add(cRef.group);
      this.cabinRefs.push(cRef);
      this.flickeringLights.push({
        light: cRef.lanternLight,
        baseIntensity: 3.1,
        seed: cabin.x * 0.7 + cabin.z,
      });

      // Haunted crate inside/beside cabin that can rattle on its own
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.75, 0.75), this.materials.cabinWood);
      crate.position.set(cabin.x - 1.8, groundHeightAt(cabin.x, cabin.z) + 0.58, cabin.z + 1.2);
      this.worldGroup.add(crate);
      this.rattlingProps.push({ mesh: crate, baseX: crate.position.x, baseZ: crate.position.z });
    }

    // 6. Caves
    for (const cave of this.layout.caves) {
      const caveMesh = createCaveMesh(this.materials);
      caveMesh.position.set(cave.x, groundHeightAt(cave.x, cave.z), cave.z);
      caveMesh.rotation.y = cave.rotationY;
      this.worldGroup.add(caveMesh);
    }

    // 7. Campsites
    for (const camp of this.layout.campsites) {
      const { group, emberLight } = createCampsiteMesh(this.materials);
      group.position.set(camp.x, groundHeightAt(camp.x, camp.z), camp.z);
      group.rotation.y = camp.rotationY;
      this.worldGroup.add(group);
      this.flickeringLights.push({ light: emberLight, baseIntensity: 1.7, seed: camp.x + camp.z });
    }

    // 8. Water Refill Stations
    for (const ws of this.layout.waterStations) {
      const wsMesh = createWaterStationMesh(this.materials);
      wsMesh.position.set(ws.x, groundHeightAt(ws.x, ws.z), ws.z);
      this.worldGroup.add(wsMesh);
    }

    // 9. Generators
    for (const gen of this.layout.generators) {
      const gRef = createGeneratorMesh(this.materials);
      gRef.group.position.set(gen.x, groundHeightAt(gen.x, gen.z), gen.z);
      this.worldGroup.add(gRef.group);
      this.generatorRefs.push({ id: gen.id, mesh: gRef });
    }

    // 10. Broken Fences
    for (const f of this.layout.fences) {
      const fg = new THREE.Group();
      const post1 = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.35, 0.18), this.materials.cabinWood);
      post1.position.set(-1.3, 0.67, 0);
      const post2 = new THREE.Mesh(new THREE.BoxGeometry(0.18, f.broken ? 0.85 : 1.35, 0.18), this.materials.cabinWood);
      post2.position.set(1.3, f.broken ? 0.42 : 0.67, 0);
      if (f.broken) post2.rotation.z = 0.25;
      const rail1 = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.12, 0.1), this.materials.cabinWood);
      rail1.position.set(0, f.broken ? 0.68 : 1.0, 0);
      if (f.broken) rail1.rotation.z = -0.18;
      fg.add(post1, post2, rail1);
      fg.position.set(f.x, groundHeightAt(f.x, f.z), f.z);
      fg.rotation.y = f.rotationY;
      this.worldGroup.add(fg);
    }

    // 11. Mysterious Glowing Shrines
    for (const shrine of this.layout.shrines) {
      const sg = new THREE.Group();
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.1, 0.5, 6), this.materials.stone);
      plinth.position.y = 0.25;
      const obelisk = new THREE.Mesh(
        new THREE.ConeGeometry(0.45, 2.5, 5),
        new THREE.MeshStandardMaterial({
          color: 0x1e293b,
          emissive: shrine.color,
          emissiveIntensity: 0.75,
          roughness: 0.35,
        }),
      );
      obelisk.position.y = 1.65;
      const sLight = new THREE.PointLight(shrine.color, 2.2, 14, 1.6);
      sLight.position.y = 2.1;
      sg.add(plinth, obelisk, sLight);
      sg.position.set(shrine.x, groundHeightAt(shrine.x, shrine.z), shrine.z);
      this.worldGroup.add(sg);
    }

    // 12. Collectible Items (Water Bottles, Cabin Key, Mysterious Notes, Forest Ward)
    for (const item of this.layout.items) {
      const ig = new THREE.Group();
      if (item.kind === 'water_bottle') {
        const body = new THREE.Mesh(
          new THREE.CylinderGeometry(0.14, 0.15, 0.44, 10),
          this.materials.waterGlow,
        );
        const cap = new THREE.Mesh(
          new THREE.CylinderGeometry(0.08, 0.08, 0.1, 8),
          new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.3 }),
        );
        cap.position.y = 0.26;
        ig.add(body, cap);
      } else if (item.kind === 'key') {
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(0.18, 0.045, 8, 16),
          new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xd97706, emissiveIntensity: 0.9, metalness: 0.85, roughness: 0.2 }),
        );
        const shaft = new THREE.Mesh(
          new THREE.BoxGeometry(0.07, 0.36, 0.05),
          new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xd97706, emissiveIntensity: 0.9, metalness: 0.85, roughness: 0.2 }),
        );
        shaft.position.y = -0.28;
        ig.add(ring, shaft);
      } else if (item.kind === 'note') {
        const paper = new THREE.Mesh(
          new THREE.BoxGeometry(0.42, 0.04, 0.56),
          new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0x78350f, emissiveIntensity: 0.55, roughness: 0.8 }),
        );
        paper.rotation.x = 0.25;
        ig.add(paper);
      } else {
        const relic = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.35, 0),
          new THREE.MeshStandardMaterial({ color: 0x34d399, emissive: 0x10b981, emissiveIntensity: 1.4, roughness: 0.15 }),
        );
        ig.add(relic);
      }
      ig.position.set(item.x, item.y, item.z);
      ig.visible = !item.collected;
      this.worldGroup.add(ig);
      this.itemMeshes.set(item.id, ig);
    }

    // 13. North Forest Exit Gate
    const gate = createExitGateMesh(this.materials);
    gate.group.position.set(
      this.layout.exitGate.x,
      groundHeightAt(this.layout.exitGate.x, this.layout.exitGate.z),
      this.layout.exitGate.z,
    );
    this.worldGroup.add(gate.group);
    this.exitGateRef = gate;
  }

  private syncGhostRigs(): void {
    while (this.ghostRigs.length > 0) {
      const old = this.ghostRigs.pop()!;
      this.actorsGroup.remove(old.group);
    }
    for (const g of this.ghosts) {
      const rig = createGhostRig(g.archetype);
      rig.group.position.set(g.x, g.y, g.z);
      this.actorsGroup.add(rig.group);
      this.ghostRigs.push(rig);
    }
  }

  public startSolo(seed?: number, fromUserGesture = true): void {
    if (fromUserGesture) this.audio.unlock();
    this.mode = 'solo';
    const chosenSeed = seed ?? Math.floor(Math.random() * 900000) + 100000;
    this.layout = generateWorld(chosenSeed, 'solo');
    this.rebuildWorldMeshes();
    this.ghosts = createInitialGhosts(chosenSeed);
    this.syncGhostRigs();
    this.clearRemoteSurvivors();

    this.localPlayerId = 'local';
    this.localPlayer = this.createEmptyLocalPlayer();
    this.localPlayer.invulnerableUntil = Date.now() + 4000;
    this.vy = 0;
    this.grounded = true;
    this.cabinUnlocked = false;
    this.exitUnlocked = false;
    this.elapsedSeconds = 0;
    this.ghostsRepelled = 0;
    this.outcomeReason = '';
    this.activeLoreNote = null;
    this.jumpscareTimer = 0;
    this.trauma = 0;

    this.keys.clear();
    this.mouseDown = false;
    this.setPhase('playing');
  }

  public startMultiplayerMatch(localUserId: string, initialState: RoomStatePayload): void {
    this.audio.unlock();
    this.mode = 'multiplayer';
    this.localPlayerId = localUserId;
    this.layout = generateWorld(initialState.seed, 'multiplayer');
    this.rebuildWorldMeshes();
    this.ghosts = initialState.ghosts.map((g) => ({ ...g }));
    this.syncGhostRigs();
    this.clearRemoteSurvivors();

    const me = initialState.players.find((p) => p.id === localUserId);
    this.localPlayer = me ? { ...me } : this.createEmptyLocalPlayer();
    this.vy = 0;
    this.grounded = true;
    this.cabinUnlocked = initialState.cabinUnlocked;
    this.exitUnlocked = initialState.exitUnlocked;
    this.elapsedSeconds = initialState.elapsedSeconds;
    this.ghostsRepelled = initialState.ghostsRepelled;
    this.outcomeReason = initialState.outcomeReason;
    this.activeLoreNote = null;
    this.jumpscareTimer = 0;
    this.trauma = 0;

    this.keys.clear();
    this.mouseDown = false;
    this.applyMultiplayerState(initialState);
    this.setPhase('playing');
  }

  public applyMultiplayerState(state: RoomStatePayload): void {
    if (this.mode !== 'multiplayer') return;
    this.lastRoomState = state;
    this.elapsedSeconds = state.elapsedSeconds;
    this.ghostsRepelled = state.ghostsRepelled;
    this.cabinUnlocked = state.cabinUnlocked;
    this.exitUnlocked = state.exitUnlocked;
    this.outcomeReason = state.outcomeReason;

    // Sync world items/generators/cabins
    this.layout.generators = state.generators;
    this.layout.items = state.items;
    this.layout.waterStations = state.waterStations;
    if (this.cabinRefs[0]) {
      this.cabinRefs[0].doorMesh.visible = !state.cabinUnlocked;
    }
    for (const item of state.items) {
      const mesh = this.itemMeshes.get(item.id);
      if (mesh) mesh.visible = !item.collected;
    }

    // Sync authoritative local status (water, healthState, downedTimer, reviveProgress, hasKey)
    const me = state.players.find((p) => p.id === this.localPlayerId);
    if (me) {
      const wasDowned = this.localPlayer.healthState === 'downed';
      this.localPlayer.water = me.water;
      this.localPlayer.healthState = me.healthState;
      this.localPlayer.downedTimer = me.downedTimer;
      this.localPlayer.reviveProgress = me.reviveProgress;
      this.localPlayer.revivedBy = me.revivedBy;
      this.localPlayer.invulnerableUntil = me.invulnerableUntil;
      this.localPlayer.hasKey = me.hasKey;

      if (!wasDowned && me.healthState === 'downed') {
        this.jumpscareTimer = 0.75;
        this.trauma = 1.0;
        this.audio.playJumpscare();
      }
      if (wasDowned && me.healthState === 'alive') {
        this.audio.playReviveChime();
      }
    }

    // Sync remote teammates
    const activeIds = new Set<string>();
    for (const p of state.players) {
      if (p.id === this.localPlayerId) continue;
      activeIds.add(p.id);
      let entry = this.remoteSurvivors.get(p.id);
      if (!entry) {
        const rig = createSurvivorRig(p.color);
        rig.group.position.set(p.x, p.y, p.z);
        this.actorsGroup.add(rig.group);
        entry = { rig, targetX: p.x, targetY: p.y, targetZ: p.z, targetYaw: p.yaw, state: { ...p } };
        this.remoteSurvivors.set(p.id, entry);
      }
      entry.targetX = p.x;
      entry.targetY = p.y;
      entry.targetZ = p.z;
      entry.targetYaw = p.yaw;
      entry.state = { ...p };
    }
    for (const [id, entry] of this.remoteSurvivors.entries()) {
      if (!activeIds.has(id)) {
        this.actorsGroup.remove(entry.rig.group);
        this.remoteSurvivors.delete(id);
      }
    }

    // Sync ghosts
    for (let i = 0; i < state.ghosts.length && i < this.ghosts.length; i++) {
      this.ghosts[i] = { ...state.ghosts[i] };
    }

    // Spatial audio cues for recent events
    if (state.recentEvent && state.recentEvent.timestamp > this.lastProcessedEventTs) {
      this.lastProcessedEventTs = state.recentEvent.timestamp;
      if (state.recentEvent.type === 'revive') this.audio.playReviveChime();
      else if (state.recentEvent.type === 'water_share') this.audio.playPickup('water');
      else if (state.recentEvent.type === 'objective') this.audio.playPickup('generator');
    }

    if (state.status === 'victory' && this.phase !== 'victory') {
      this.audio.playPickup('victory');
      this.setPhase('victory');
    } else if (state.status === 'gameover' && this.phase !== 'gameover') {
      this.setPhase('gameover');
    }
  }

  private clearRemoteSurvivors(): void {
    for (const entry of this.remoteSurvivors.values()) {
      this.actorsGroup.remove(entry.rig.group);
    }
    this.remoteSurvivors.clear();
  }

  public setPhase(next: GamePhase): void {
    this.phase = next;
    document.body.dataset.state = next === 'victory' ? 'gameover' : next;
    if (next !== 'playing') {
      this.keys.clear();
      this.mouseDown = false;
      this.audio.setSpraying(false);
      if (document.pointerLockElement) {
        document.exitPointerLock?.();
      }
    } else {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    }
    this.callbacks.onPhaseChange(next);
    this.emitHud(true);
  }

  public returnToTitle(): void {
    this.clearRemoteSurvivors();
    this.mode = 'solo';
    this.setPhase('title');
  }

  public updateSettings(partial: Partial<GameSettings>): void {
    this.settings = { ...this.settings, ...partial };
    this.audio.setMuted(this.settings.muted);
    this.audio.setVolume(this.settings.masterVolume);
    if (this.camera.fov !== this.settings.fov) {
      this.camera.fov = this.settings.fov;
      this.camera.updateProjectionMatrix();
    }
    this.emitHud(true);
  }

  public toggleCameraMode(): CameraMode {
    const next: CameraMode =
      this.settings.cameraMode === 'first-person' ? 'third-person' : 'first-person';
    this.updateSettings({ cameraMode: next });
    return next;
  }

  public requestPointerLock(): void {
    if (this.phase === 'playing') {
      this.audio.unlock();
      try {
        this.renderer.domElement.requestPointerLock?.();
      } catch {
        // Ignore in headless environments
      }
    }
  }

  public triggerInteract(): void {
    this.eJustPressed = true;
  }

  public triggerShareWater(): void {
    this.gJustPressed = true;
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('visibilitychange', this.onVisibility);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    document.addEventListener('mousemove', this.onMouseMove);
    this.renderer.domElement.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (this.phase === 'playing') {
        e.preventDefault();
        this.setPhase('paused');
        return;
      } else if (this.phase === 'paused') {
        e.preventDefault();
        this.setPhase('playing');
        return;
      }
    }

    if (this.phase !== 'playing') return;

    if (!this.keys.has(e.code)) {
      if (this.phase === 'playing') this.audio.unlock();
      if (e.code === 'KeyE') this.eJustPressed = true;
      if (e.code === 'KeyG') this.gJustPressed = true;
      if (e.code === 'Space') this.spaceBuffered = 0.12;
      if (e.code === 'KeyC') this.toggleCameraMode();
      if (e.code === 'KeyM') this.updateSettings({ muted: !this.settings.muted });
    }
    this.keys.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private onBlur = (): void => {
    this.keys.clear();
    this.mouseDown = false;
    this.draggingLook = false;
    this.audio.setSpraying(false);
  };

  private onVisibility = (): void => {
    if (document.hidden) this.onBlur();
  };

  private onPointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.emitHud(true);
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (this.phase !== 'playing') return;
    this.audio.unlock();
    if (e.button === 0) {
      this.mouseDown = true;
      if (!this.pointerLocked) {
        this.draggingLook = true;
        this.lastDragX = e.clientX;
        this.lastDragY = e.clientY;
        // Request pointer lock on canvas click for seamless FPS look
        this.requestPointerLock();
      }
    }
  };

  private onMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) {
      this.mouseDown = false;
      this.draggingLook = false;
    }
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (this.phase !== 'playing' || this.localPlayer.healthState !== 'alive') return;
    if (this.pointerLocked) {
      this.localPlayer.yaw -= e.movementX * this.settings.mouseSensitivity;
      this.localPlayer.pitch = THREE.MathUtils.clamp(
        this.localPlayer.pitch - e.movementY * this.settings.mouseSensitivity,
        -1.25,
        1.2,
      );
    } else if (this.draggingLook) {
      const dx = e.clientX - this.lastDragX;
      const dy = e.clientY - this.lastDragY;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
      this.localPlayer.yaw -= dx * this.settings.mouseSensitivity;
      this.localPlayer.pitch = THREE.MathUtils.clamp(
        this.localPlayer.pitch - dy * this.settings.mouseSensitivity,
        -1.25,
        1.2,
      );
    }
  };

  private handleResize(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const rawDt = (now - this.lastTime) / 1000;
      this.lastTime = now;
      const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

      this.update(dt, now);
      this.renderer.render(this.scene, this.camera);

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    tick();
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private update(dt: number, nowMs: number): void {
    const timeSec = nowMs * 0.001;

    // Flicker cabin lanterns & ember firepits
    for (const fl of this.flickeringLights) {
      const flicker =
        0.82 +
        Math.sin(timeSec * 9.5 + fl.seed) * 0.1 +
        Math.sin(timeSec * 23.1 + fl.seed * 2) * 0.08;
      fl.light.intensity = fl.baseIntensity * flicker;
    }

    // Rotate collectible items & update generator beacon colors
    for (const item of this.layout.items) {
      const mesh = this.itemMeshes.get(item.id);
      if (mesh && mesh.visible) {
        mesh.rotation.y += dt * 1.4;
        mesh.position.y = item.y + Math.sin(timeSec * 2.6 + item.x) * 0.1;
      }
    }
    for (const gRef of this.generatorRefs) {
      const gen = this.layout.generators.find((g) => g.id === gRef.id);
      const active = Boolean(gen?.activated);
      const col = active ? 0x22c55e : 0xef4444;
      const mat = gRef.mesh.beaconMesh.material as THREE.MeshStandardMaterial;
      mat.color.setHex(col);
      mat.emissive.setHex(col);
      gRef.mesh.beaconLight.color.setHex(col);
      gRef.mesh.beaconLight.intensity = active ? 2.8 : 1.2 + Math.sin(timeSec * 5) * 0.6;
    }
    if (this.exitGateRef) {
      const open = this.exitUnlocked;
      const col = open ? 0x34d399 : 0xef4444;
      this.exitGateRef.beaconMat.color.setHex(col);
      this.exitGateRef.beaconMat.emissive.setHex(col);
      this.exitGateRef.statusLight.color.setHex(col);
      const targetAngle = open ? Math.PI * 0.42 : 0;
      this.exitGateRef.leftGate.rotation.y = THREE.MathUtils.damp(this.exitGateRef.leftGate.rotation.y, -targetAngle, 5, dt);
      this.exitGateRef.rightGate.rotation.y = THREE.MathUtils.damp(this.exitGateRef.rightGate.rotation.y, targetAngle, 5, dt);
    }

    // Update ambient spores
    for (let i = 0; i < this.spores.length; i++) {
      const s = this.spores[i];
      const y = s.y + Math.sin(timeSec * s.speed + s.phase) * 0.45;
      _vec3A.set(s.x + Math.cos(timeSec * 0.25 + s.phase) * 0.4, y, s.z);
      _quat.identity();
      _vec3B.set(1, 1, 1);
      _mat4.compose(_vec3A, _quat, _vec3B);
      this.sporeInstanced.setMatrixAt(i, _mat4);
    }
    this.sporeInstanced.instanceMatrix.needsUpdate = true;

    // Title Screen Scenic Live Camera Tour
    if (this.phase === 'title') {
      this.localRig.group.visible = false;
      this.fpSprayer.group.visible = false;
      this.fpHeadlamp.intensity = 0;
      const angle = timeSec * 0.14;
      const cx = 6 + Math.sin(angle) * 14;
      const cz = 4 + Math.cos(angle) * 10;
      this.camera.position.set(cx, groundHeightAt(cx, cz) + 4.2, cz);
      this.camera.lookAt(0, 2.2, -22);
      this.updateGhostsVisuals(dt, timeSec);
      this.updateWaterParticles(dt);
      return;
    }

    if (this.phase === 'paused' || this.phase === 'gameover' || this.phase === 'victory') {
      this.updateWaterParticles(dt);
      return;
    }

    // Active Playing Phase
    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      this.updateCamera(dt, timeSec);
      return;
    }

    if (this.jumpscareTimer > 0) {
      this.jumpscareTimer -= dt;
      this.trauma = Math.max(this.trauma, 0.75);
      const jGhost = this.ghostRigs[this.jumpscareGhostIdx];
      if (jGhost) {
        const fx = -Math.sin(this.localPlayer.yaw);
        const fz = -Math.cos(this.localPlayer.yaw);
        jGhost.group.position.set(this.localPlayer.x + fx * 1.1, this.localPlayer.y, this.localPlayer.z + fz * 1.1);
        jGhost.group.rotation.y = this.localPlayer.yaw + Math.PI;
      }
      this.updateCamera(dt, timeSec);
      if (this.jumpscareTimer <= 0 && this.mode === 'solo') {
        this.setPhase('gameover');
      }
      return;
    }

    this.elapsedSeconds += dt;
    this.stepLocalMovement(dt);
    this.stepWaterSpray(dt);

    if (this.mode === 'solo') {
      this.stepSoloInteractions(dt);
      this.stepSoloGhosts(dt, timeSec);
    } else {
      this.stepMultiplayerInteractions();
      this.sendMultiplayerTick(nowMs);
      this.interpolateRemoteSurvivors(dt);
    }

    this.updateLocalRigVisuals(dt, timeSec);
    this.updateGhostsVisuals(dt, timeSec);
    this.updateWaterParticles(dt);
    this.updateCamera(dt, timeSec);

    // Subtle haunted rattling props when ghosts are nearby
    const nearestGhostDist = this.getNearestGhostDist();
    for (const prop of this.rattlingProps) {
      if (nearestGhostDist < 22) {
        prop.mesh.position.x = prop.baseX + Math.sin(timeSec * 34) * 0.03;
        prop.mesh.position.z = prop.baseZ + Math.cos(timeSec * 29) * 0.03;
      } else {
        prop.mesh.position.x = prop.baseX;
        prop.mesh.position.z = prop.baseZ;
      }
    }

    // Spatial Horror Audio cues
    this.audio.updateListener(this.localPlayer.x, this.localPlayer.y + 1.6, this.localPlayer.z, this.localPlayer.yaw);
    this.audio.updateProximityHeartbeat(nearestGhostDist);
    if (this.localPlayer.water > 0 && this.localPlayer.water <= 22 && this.localPlayer.spraying) {
      this.audio.playLowWaterWarning();
    }

    this.eJustPressed = false;
    this.gJustPressed = false;

    if (nowMs - this.lastHudEmit > 90) {
      this.lastHudEmit = nowMs;
      this.emitHud(false);
    }
  }

  private stepLocalMovement(dt: number): void {
    const p = this.localPlayer;
    if (p.healthState !== 'alive') {
      p.spraying = false;
      p.sprinting = false;
      this.audio.setSpraying(false);
      return;
    }

    const fwd = (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const strafe = (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);

    // Keyboard turn fallback (Q / ArrowLeft optional? A/D strafe, mouse looks)
    const sprinting = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) && fwd > 0;
    p.sprinting = sprinting;

    const speed = sprinting ? 8.3 : 5.4;
    const sinY = Math.sin(p.yaw);
    const cosY = Math.cos(p.yaw);

    let vx = (-sinY * fwd + cosY * strafe);
    let vz = (-cosY * fwd - sinY * strafe);
    const mag = Math.hypot(vx, vz);
    if (mag > 0.001) {
      vx = (vx / mag) * speed;
      vz = (vz / mag) * speed;
      const stepDist = speed * dt;
      this.walkDistance += stepDist;
      if (this.grounded) this.audio.playFootstep(sprinting);
    }

    const nextPos = resolveCircleCollisions(
      p.x + vx * dt,
      p.z + vz * dt,
      PLAYER_RADIUS,
      this.layout.colliders,
      WORLD_RADIUS,
      this.cabinUnlocked,
    );
    p.x = nextPos.x;
    p.z = nextPos.z;

    // Jump + gravity + coyote time
    const floorY = groundHeightAt(p.x, p.z);
    if (this.grounded) {
      this.coyoteTimer = 0.1;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }
    this.spaceBuffered = Math.max(0, this.spaceBuffered - dt);

    if (this.spaceBuffered > 0 && this.coyoteTimer > 0) {
      this.vy = 6.4;
      this.grounded = false;
      this.coyoteTimer = 0;
      this.spaceBuffered = 0;
    }

    this.vy -= 17.5 * dt;
    p.y += this.vy * dt;
    if (p.y <= floorY) {
      p.y = floorY;
      this.vy = 0;
      this.grounded = true;
    } else {
      this.grounded = false;
    }
  }

  private stepWaterSpray(dt: number): void {
    const p = this.localPlayer;
    const wantsSpray = this.mouseDown && p.healthState === 'alive' && p.water > 0;
    p.spraying = wantsSpray;
    this.audio.setSpraying(wantsSpray);

    if (wantsSpray) {
      if (this.mode === 'solo') {
        p.water = Math.max(0, p.water - WATER_SPRAY_DRAIN_PER_SEC * dt);
        const { repelledIds } = applyWaterSprayToGhosts(p, this.ghosts, dt);
        if (repelledIds.length > 0) {
          this.ghostsRepelled += repelledIds.length;
          this.hitstopTimer = 0.04;
          this.trauma = Math.min(1, this.trauma + 0.25);
          const g = this.ghosts.find((gh) => gh.id === repelledIds[0]);
          if (g) this.audio.playSpatialGhostSound(g.x, g.y, g.z, 'retreat');
        }
      }
      // Spawn pooled water particles from nozzle
      this.spawnWaterSprayParticles(5);
    }
  }

  private spawnWaterSprayParticles(count: number): void {
    const p = this.localPlayer;
    const isFp = this.settings.cameraMode === 'first-person';
    if (isFp) {
      this.fpSprayer.nozzleTip.getWorldPosition(_vec3A);
    } else {
      this.localRig.sprayerNozzleWorld.getWorldPosition(_vec3A);
    }

    const fwdX = -Math.sin(p.yaw) * Math.cos(p.pitch);
    const fwdY = Math.sin(p.pitch);
    const fwdZ = -Math.cos(p.yaw) * Math.cos(p.pitch);

    for (let i = 0; i < count; i++) {
      const slot = this.waterPool[this.waterCursor];
      this.waterCursor = (this.waterCursor + 1) % this.waterPool.length;
      slot.active = true;
      slot.x = _vec3A.x;
      slot.y = _vec3A.y;
      slot.z = _vec3A.z;
      slot.vx = fwdX * 16 + (Math.random() - 0.5) * 2.2;
      slot.vy = fwdY * 16 + (Math.random() - 0.5) * 1.8 + 0.6;
      slot.vz = fwdZ * 16 + (Math.random() - 0.5) * 2.2;
      slot.life = 0;
      slot.maxLife = 0.42 + Math.random() * 0.2;
    }
  }

  private updateWaterParticles(dt: number): void {
    for (let i = 0; i < this.waterPool.length; i++) {
      const pt = this.waterPool[i];
      if (!pt.active) {
        _mat4.makeScale(0, 0, 0);
        this.waterInstanced.setMatrixAt(i, _mat4);
        continue;
      }
      pt.life += dt;
      if (pt.life >= pt.maxLife) {
        pt.active = false;
        _mat4.makeScale(0, 0, 0);
        this.waterInstanced.setMatrixAt(i, _mat4);
        continue;
      }
      pt.vy -= 9.5 * dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.z += pt.vz * dt;
      const s = (1 - pt.life / pt.maxLife) * (0.7 + pt.life * 2.2);
      _vec3A.set(pt.x, pt.y, pt.z);
      _quat.identity();
      _vec3B.set(s, s, s * 1.4);
      _mat4.compose(_vec3A, _quat, _vec3B);
      this.waterInstanced.setMatrixAt(i, _mat4);
    }
    this.waterInstanced.instanceMatrix.needsUpdate = true;
  }

  private findNearbyInteractable(): { kind: string; id: string; prompt: string } | null {
    const p = this.localPlayer;
    if (p.healthState !== 'alive') return null;

    // 1. Downed teammate revive takes highest priority in multiplayer!
    if (this.mode === 'multiplayer' && this.lastRoomState) {
      for (const mate of this.lastRoomState.players) {
        if (mate.id !== p.id && mate.healthState === 'downed') {
          if (Math.hypot(p.x - mate.x, p.z - mate.z) <= REVIVE_RANGE) {
            return { kind: 'revive', id: mate.id, prompt: `[Hold E] Revive ${mate.name}` };
          }
        }
      }
    }

    // 2. Water stations
    for (const ws of this.layout.waterStations) {
      if (Math.hypot(p.x - ws.x, p.z - ws.z) <= 3.6) {
        return { kind: 'water_station', id: ws.id, prompt: '[E] Refill Water Tank (100%)' };
      }
    }

    // 3. Collectible items
    for (const item of this.layout.items) {
      if (item.collected) continue;
      if (Math.hypot(p.x - item.x, p.z - item.z) <= 3.1) {
        return { kind: 'item', id: item.id, prompt: `[E] Take ${item.label}` };
      }
    }

    // 4. Locked Ranger Cabin door
    if (!this.cabinUnlocked && Math.hypot(p.x - 0, p.z - (-20.5)) <= 3.8) {
      const anyKey =
        this.localPlayer.hasKey ||
        Boolean(this.lastRoomState?.players.some((pl) => pl.hasKey));
      return {
        kind: 'cabin_door',
        id: 'ranger_cabin',
        prompt: anyKey ? '[E] Unlock Ranger Cabin' : 'Locked — Find Cabin Key First',
      };
    }

    // 5. Generators
    for (const gen of this.layout.generators) {
      if (!gen.activated && Math.hypot(p.x - gen.x, p.z - gen.z) <= 3.5) {
        return { kind: 'generator', id: gen.id, prompt: `[E] Activate ${gen.label}` };
      }
    }

    // 6. North Forest Exit Gate
    if (Math.hypot(p.x - this.layout.exitGate.x, p.z - this.layout.exitGate.z) <= 4.8) {
      return {
        kind: 'exit_gate',
        id: 'exit_gate',
        prompt: this.exitUnlocked
          ? '[E] Escape the Haunted Woods'
          : 'Exit Gate Sealed — Complete Objectives',
      };
    }

    return null;
  }

  private stepSoloInteractions(_dt: number): void {
    const p = this.localPlayer;
    if (this.eJustPressed) {
      const target = this.findNearbyInteractable();
      if (target) {
        if (target.kind === 'water_station') {
          p.water = p.maxWater;
          this.audio.playPickup('water');
        } else if (target.kind === 'item') {
          const item = this.layout.items.find((i) => i.id === target.id && !i.collected);
          if (item) {
            item.collected = true;
            const mesh = this.itemMeshes.get(item.id);
            if (mesh) mesh.visible = false;
            if (item.kind === 'water_bottle') {
              p.water = Math.min(p.maxWater, p.water + 35);
              this.audio.playPickup('water');
            } else if (item.kind === 'key') {
              p.hasKey = true;
              this.audio.playPickup('key');
            } else {
              this.audio.playPickup('key');
              if (item.kind === 'note' && item.loreText) {
                this.activeLoreNote = {
                  title: item.label,
                  text: item.loreText,
                  until: Date.now() + 6500,
                };
              }
            }
          }
        } else if (target.kind === 'cabin_door' && p.hasKey && !this.cabinUnlocked) {
          this.cabinUnlocked = true;
          this.layout.cabins[0].locked = false;
          if (this.cabinRefs[0]) this.cabinRefs[0].doorMesh.visible = false;
          this.audio.playPickup('key');
        } else if (target.kind === 'generator') {
          const gen = this.layout.generators.find((g) => g.id === target.id);
          if (gen && !gen.activated) {
            gen.activated = true;
            gen.progress = 1;
            this.audio.playPickup('generator');
          }
        } else if (target.kind === 'exit_gate' && this.exitUnlocked) {
          this.audio.playPickup('victory');
          this.outcomeReason = 'You survived the Haunted Woods and escaped alive!';
          this.setPhase('victory');
          return;
        }
      }
    }

    if (!this.exitUnlocked && areCoreObjectivesComplete(this.layout, this.cabinUnlocked)) {
      this.exitUnlocked = true;
      this.layout.exitGate.unlocked = true;
      this.audio.playPickup('generator');
    }
  }

  private stepSoloGhosts(dt: number, _timeSec: number): void {
    const noise =
      this.localPlayer.sprinting || this.localPlayer.spraying
        ? { x: this.localPlayer.x, z: this.localPlayer.z }
        : null;

    for (let i = 0; i < this.ghosts.length; i++) {
      const ghost = this.ghosts[i];
      const prevBehavior = ghost.behavior;
      const { caughtPlayerId, screamerAppeared } = stepGhostAI(
        ghost,
        [this.localPlayer],
        this.layout.colliders,
        this.elapsedSeconds,
        dt,
        this.rng,
        noise,
      );

      if (screamerAppeared || (prevBehavior !== 'chase' && ghost.behavior === 'chase')) {
        this.audio.playSpatialGhostSound(ghost.x, ghost.y, ghost.z, 'chase');
      } else if (Math.random() < dt * 0.14) {
        this.audio.playSpatialGhostSound(ghost.x, ghost.y, ghost.z, 'whisper');
      }

      if (caughtPlayerId) {
        this.jumpscareTimer = 0.9;
        this.jumpscareGhostIdx = i;
        this.trauma = 1.0;
        this.outcomeReason = `Caught by the ${ghost.name} in the darkness.`;
        this.audio.playJumpscare();
        return;
      }
    }
  }

  private stepMultiplayerInteractions(): void {
    if (this.eJustPressed) {
      const target = this.findNearbyInteractable();
      if (target && target.kind !== 'revive') {
        this.callbacks.onSendInteract(target.kind, target.id);
        if (target.kind === 'water_station') this.audio.playPickup('water');
        else if (target.kind === 'item') {
          const item = this.layout.items.find((i) => i.id === target.id);
          if (item?.kind === 'note' && item.loreText) {
            this.activeLoreNote = { title: item.label, text: item.loreText, until: Date.now() + 6500 };
          }
          this.audio.playPickup('key');
        }
      }
    }
    if (this.gJustPressed && this.lastRoomState) {
      const mate = this.findNearbyWaterShareTarget();
      if (mate) {
        this.callbacks.onSendShareWater(mate.id);
      }
    }
  }

  private findNearbyWaterShareTarget(): PlayerState | null {
    if (!this.lastRoomState || this.localPlayer.healthState !== 'alive' || this.localPlayer.water < 30) {
      return null;
    }
    let best: PlayerState | null = null;
    let bestDist = Infinity;
    for (const mate of this.lastRoomState.players) {
      if (mate.id === this.localPlayerId || mate.healthState !== 'alive' || mate.water >= mate.maxWater) continue;
      const d = Math.hypot(mate.x - this.localPlayer.x, mate.z - this.localPlayer.z);
      if (d <= WATER_SHARE_RANGE && d < bestDist) {
        bestDist = d;
        best = mate;
      }
    }
    return best;
  }

  private sendMultiplayerTick(nowMs: number): void {
    if (nowMs - this.lastNetSend < 50) return; // 20Hz input sync
    this.lastNetSend = nowMs;
    const p = this.localPlayer;
    this.callbacks.onSendMultiplayerInput({
      x: p.x,
      y: p.y,
      z: p.z,
      yaw: p.yaw,
      pitch: p.pitch,
      spraying: p.spraying,
      sprinting: p.sprinting,
      holdingRevive: this.keys.has('KeyE'),
    });
  }

  private interpolateRemoteSurvivors(dt: number): void {
    for (const entry of this.remoteSurvivors.values()) {
      const g = entry.rig.group;
      g.position.x = THREE.MathUtils.damp(g.position.x, entry.targetX, 12, dt);
      g.position.y = THREE.MathUtils.damp(g.position.y, entry.targetY, 12, dt);
      g.position.z = THREE.MathUtils.damp(g.position.z, entry.targetZ, 12, dt);
      g.rotation.y = entry.targetYaw;
      entry.rig.bodyGroup.rotation.x = entry.state.healthState === 'downed' ? Math.PI / 2 : 0;
      entry.rig.bodyGroup.position.y = entry.state.healthState === 'downed' ? 0.35 : 0;
      g.visible = entry.state.healthState !== 'eliminated';
    }
  }

  private updateLocalRigVisuals(dt: number, timeSec: number): void {
    const p = this.localPlayer;
    const isTp = this.settings.cameraMode === 'third-person';
    this.localRig.group.visible = isTp && p.healthState !== 'eliminated';
    this.fpSprayer.group.visible = !isTp && p.healthState === 'alive';
    this.fpHeadlamp.intensity = !isTp && p.healthState === 'alive' ? 3.2 : 0;
    this.localRig.headlamp.intensity = isTp && p.healthState === 'alive' ? 2.8 : 0;

    this.localRig.group.position.set(p.x, p.y, p.z);
    this.localRig.group.rotation.y = p.yaw;

    if (p.healthState === 'downed') {
      this.localRig.bodyGroup.rotation.x = Math.PI / 2;
      this.localRig.bodyGroup.position.y = 0.35;
    } else {
      this.localRig.bodyGroup.rotation.x = 0;
      this.localRig.bodyGroup.position.y = 0;
      const swing = Math.sin(this.walkDistance * 2.2) * 0.48;
      this.localRig.leftLeg.rotation.x = swing;
      this.localRig.rightLeg.rotation.x = -swing;
      this.localRig.leftArm.rotation.x = -swing * 0.7;
    }

    // First-person sprayer bob & water gauge
    const recoil = p.spraying ? Math.sin(timeSec * 42) * 0.012 : 0;
    this.fpSprayer.group.position.set(
      0.28 + Math.sin(this.walkDistance * 1.4) * 0.012,
      -0.24 + Math.abs(Math.cos(this.walkDistance * 1.4)) * 0.012,
      -0.42 + recoil,
    );
    const fillRatio = Math.max(0.02, p.water / p.maxWater);
    this.fpSprayer.gaugeFill.scale.z = fillRatio;
    const gMat = this.fpSprayer.gaugeFill.material as THREE.MeshBasicMaterial;
    gMat.color.setHex(p.water < 25 ? 0xef4444 : 0x38bdf8);

    void dt;
  }

  private updateGhostsVisuals(dt: number, timeSec: number): void {
    for (let i = 0; i < this.ghosts.length && i < this.ghostRigs.length; i++) {
      const g = this.ghosts[i];
      const rig = this.ghostRigs[i];
      rig.group.position.x = THREE.MathUtils.damp(rig.group.position.x, g.x, 12, dt);
      rig.group.position.y = THREE.MathUtils.damp(rig.group.position.y, g.y, 12, dt);
      rig.group.position.z = THREE.MathUtils.damp(rig.group.position.z, g.z, 12, dt);
      rig.group.rotation.y = g.yaw;

      // Hovering eerie sway
      rig.coreMesh.position.y = 0.14 + Math.sin(timeSec * 3.1 + i * 1.7) * 0.14;
      rig.auraLight.intensity =
        g.behavior === 'telegraph'
          ? 4.2
          : g.behavior === 'chase'
            ? 2.4
            : g.behavior === 'retreat'
              ? 0.5
              : 1.4;
    }
  }

  private updateCamera(dt: number, _timeSec: number): void {
    const p = this.localPlayer;
    this.trauma = Math.max(0, this.trauma - dt * 1.8);
    const shake = this.trauma * this.trauma * 0.08;
    const shakeX = (Math.random() - 0.5) * shake;
    const shakeY = (Math.random() - 0.5) * shake;

    const eyeH = p.healthState === 'downed' ? 0.55 : 1.65;

    if (this.settings.cameraMode === 'first-person') {
      this.camera.position.set(p.x + shakeX, p.y + eyeH + shakeY, p.z);
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.y = p.yaw + shakeX * 0.5;
      this.camera.rotation.x = p.pitch + shakeY * 0.5;
      this.camera.rotation.z = p.healthState === 'downed' ? 0.25 : 0;
    } else {
      // Third-person camera with obstacle pull-in so it never clips through trees or cabin walls
      const desiredDist = 4.6;
      const sinY = Math.sin(p.yaw);
      const cosY = Math.cos(p.yaw);
      const horizDist = Math.cos(p.pitch * 0.65) * desiredDist;
      const camOffsetY = 2.2 - Math.sin(p.pitch * 0.65) * 2.1;

      const anchorX = p.x;
      const anchorZ = p.z;
      let backX = sinY;
      let backZ = cosY;

      // March along camera arm to pull in before colliding with trees/rocks/walls
      let safeDist = horizDist;
      for (let step = 0.6; step <= horizDist; step += 0.45) {
        const testX = anchorX + backX * step;
        const testZ = anchorZ + backZ * step;
        let blocked = false;
        for (let c = 0; c < this.layout.colliders.length; c++) {
          const col = this.layout.colliders[c];
          if (Math.hypot(testX - col.x, testZ - col.z) < col.radius + 0.35) {
            blocked = true;
            break;
          }
        }
        if (blocked) {
          safeDist = Math.max(0.9, step - 0.35);
          break;
        }
      }

      const targetCamX = anchorX + backX * safeDist;
      const targetCamZ = anchorZ + backZ * safeDist;
      const targetCamY = Math.max(groundHeightAt(targetCamX, targetCamZ) + 0.55, p.y + camOffsetY);

      _vec3A.set(targetCamX, targetCamY, targetCamZ);
      this.camPosCurrent.lerp(_vec3A, 1 - Math.exp(-14 * dt));
      this.camera.position.set(
        this.camPosCurrent.x + shakeX,
        this.camPosCurrent.y + shakeY,
        this.camPosCurrent.z,
      );

      _vec3B.set(
        p.x - sinY * 4.5,
        p.y + 1.45 + Math.sin(p.pitch) * 2.5,
        p.z - cosY * 4.5,
      );
      this.camLookCurrent.lerp(_vec3B, 1 - Math.exp(-16 * dt));
      this.camera.lookAt(this.camLookCurrent);
    }
  }

  private getNearestGhostDist(): number {
    let minD = 999;
    for (const g of this.ghosts) {
      const d = Math.hypot(g.x - this.localPlayer.x, g.z - this.localPlayer.z);
      if (d < minD) minD = d;
    }
    return minD;
  }

  private emitHud(force: boolean): void {
    void force;
    const p = this.localPlayer;
    const interact = this.findNearbyInteractable();
    const shareTarget = this.findNearbyWaterShareTarget();
    const teammates = this.lastRoomState
      ? this.lastRoomState.players.filter((pl) => pl.id !== this.localPlayerId)
      : [];

    const anyKey = p.hasKey || teammates.some((t) => t.hasKey);
    const objectives =
      this.mode === 'multiplayer' && this.lastRoomState
        ? this.lastRoomState.objectives
        : computeObjectives(this.layout, anyKey, this.cabinUnlocked, this.exitUnlocked);

    let nearbyTeammateRevive: HudSnapshot['nearbyTeammateRevive'] = null;
    for (const mate of teammates) {
      if (mate.healthState === 'downed' && Math.hypot(mate.x - p.x, mate.z - p.z) <= REVIVE_RANGE + 1.5) {
        nearbyTeammateRevive = {
          id: mate.id,
          name: mate.name,
          progress: mate.reviveProgress,
          downedTimer: mate.downedTimer,
        };
        break;
      }
    }

    if (this.activeLoreNote && Date.now() > this.activeLoreNote.until) {
      this.activeLoreNote = null;
    }

    this.callbacks.onHudUpdate({
      phase: this.phase,
      mode: this.mode,
      cameraMode: this.settings.cameraMode,
      water: Math.round(p.water),
      maxWater: p.maxWater,
      lowWaterWarning: p.water <= 25,
      healthState: p.healthState,
      downedTimer: p.downedTimer,
      reviveProgress: p.reviveProgress,
      invulnerable: Date.now() < p.invulnerableUntil,
      hasKey: anyKey,
      cabinUnlocked: this.cabinUnlocked,
      exitUnlocked: this.exitUnlocked,
      objectives,
      teammates,
      nearbyPrompt: interact?.prompt ?? null,
      nearbyTeammateRevive,
      nearbyWaterShare: shareTarget
        ? { id: shareTarget.id, name: shareTarget.name, water: Math.round(shareTarget.water) }
        : null,
      nearestGhostDist: Math.round(this.getNearestGhostDist()),
      elapsedSeconds: Math.floor(this.elapsedSeconds),
      ghostsRepelled: this.ghostsRepelled,
      activeLoreNote: this.activeLoreNote ? { title: this.activeLoreNote.title, text: this.activeLoreNote.text } : null,
      jumpscareActive: this.jumpscareTimer > 0,
      outcomeReason: this.outcomeReason,
      pointerLocked: this.pointerLocked,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('visibilitychange', this.onVisibility);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    document.removeEventListener('mousemove', this.onMouseMove);
    this.renderer.domElement.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    this.resizeObserver.disconnect();
    this.materials.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
