export type GameMode = 'solo' | 'multiplayer';
export type CameraMode = 'first-person' | 'third-person';
export type GamePhase = 'title' | 'playing' | 'paused' | 'victory' | 'gameover';

export type PlayerHealthState = 'alive' | 'downed' | 'eliminated';
export type GhostArchetype = 'fast' | 'shadow' | 'screamer' | 'hunter';
export type GhostBehaviorState = 'wander' | 'investigate' | 'telegraph' | 'chase' | 'retreat';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface CircleCollider {
  id: string;
  x: number;
  z: number;
  radius: number;
  height: number;
  kind: 'tree' | 'rock' | 'wall' | 'cabin_wall' | 'station' | 'prop';
}

export interface TreeInstanceData {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotationY: number;
  variant: 'pine' | 'dead';
  tint: number;
}

export interface RockInstanceData {
  x: number;
  y: number;
  z: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  rotationY: number;
}

export interface CabinData {
  id: string;
  name: string;
  x: number;
  z: number;
  rotationY: number;
  width: number;
  depth: number;
  locked: boolean;
}

export interface CaveData {
  id: string;
  name: string;
  x: number;
  z: number;
  rotationY: number;
}

export interface CampsiteData {
  id: string;
  name?: string;
  x: number;
  z: number;
  rotationY: number;
}

export interface WaterStationData {
  id: string;
  x: number;
  z: number;
  cooldownUntil: number;
}

export interface GeneratorData {
  id: string;
  label: string;
  x: number;
  z: number;
  activated: boolean;
  progress: number;
}

export interface CollectibleItem {
  id: string;
  kind: 'water_bottle' | 'key' | 'note' | 'rune_relic';
  label: string;
  loreText?: string;
  x: number;
  y: number;
  z: number;
  collected: boolean;
}

export interface FenceSegment {
  x: number;
  z: number;
  rotationY: number;
  broken: boolean;
}

export interface TrailNode {
  x: number;
  z: number;
}

export interface ObjectiveState {
  id: string;
  title: string;
  current: number;
  target: number;
  completed: boolean;
}

export interface PlayerState {
  id: string;
  name: string;
  color: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  water: number;
  maxWater: number;
  spraying: boolean;
  sprinting: boolean;
  healthState: PlayerHealthState;
  downedTimer: number;
  maxDownedTimer: number;
  reviveProgress: number;
  revivedBy: string | null;
  invulnerableUntil: number;
  hasKey: boolean;
  connected: boolean;
}

export interface GhostState {
  id: string;
  archetype: GhostArchetype;
  name: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  behavior: GhostBehaviorState;
  targetPlayerId: string | null;
  stateTimer: number;
  retreatTimer: number;
  telegraphTimer: number;
  soakLevel: number;
  investigateX: number;
  investigateZ: number;
  wanderAngle: number;
  baseSpeed: number;
}

export interface WorldLayout {
  seed: number;
  worldRadius: number;
  spawn: Vec3;
  exitGate: { x: number; z: number; unlocked: boolean };
  cabins: CabinData[];
  caves: CaveData[];
  campsites: CampsiteData[];
  waterStations: WaterStationData[];
  generators: GeneratorData[];
  items: CollectibleItem[];
  fences: FenceSegment[];
  trailPoints: TrailNode[];
  trees: TreeInstanceData[];
  rocks: RockInstanceData[];
  colliders: CircleCollider[];
  shrines: { id: string; x: number; z: number; color: number }[];
  requiredGenerators: number;
  requiredNotes: number;
  requireRelic: boolean;
}

export interface GameSettings {
  cameraMode: CameraMode;
  mouseSensitivity: number;
  masterVolume: number;
  muted: boolean;
  fov: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  mode: GameMode;
  cameraMode: CameraMode;
  water: number;
  maxWater: number;
  lowWaterWarning: boolean;
  healthState: PlayerHealthState;
  downedTimer: number;
  reviveProgress: number;
  invulnerable: boolean;
  hasKey: boolean;
  cabinUnlocked: boolean;
  exitUnlocked: boolean;
  objectives: ObjectiveState[];
  teammates: PlayerState[];
  nearbyPrompt: string | null;
  nearbyTeammateRevive: { id: string; name: string; progress: number; downedTimer: number } | null;
  nearbyWaterShare: { id: string; name: string; water: number } | null;
  nearestGhostDist: number;
  elapsedSeconds: number;
  ghostsRepelled: number;
  activeLoreNote: { title: string; text: string } | null;
  jumpscareActive: boolean;
  outcomeReason: string;
  pointerLocked: boolean;
}

export interface AuthUser {
  id: string;
  name: string;
  email?: string;
  provider: 'google' | 'guest';
  token: string;
}

export interface RoomSummary {
  id: string;
  name: string;
  hostName: string;
  playerCount: number;
  maxPlayers: number;
  status: 'waiting' | 'playing';
  seed: number;
}

export interface RoomStatePayload {
  roomId: string;
  roomName: string;
  hostId: string;
  status: 'waiting' | 'playing' | 'victory' | 'gameover';
  seed: number;
  elapsedSeconds: number;
  players: PlayerState[];
  ghosts: GhostState[];
  generators: GeneratorData[];
  items: CollectibleItem[];
  waterStations: WaterStationData[];
  cabinUnlocked: boolean;
  exitUnlocked: boolean;
  objectives: ObjectiveState[];
  outcomeReason: string;
  ghostsRepelled: number;
  recentEvent?: {
    type: 'jumpscare' | 'revive' | 'water_share' | 'objective' | 'whisper' | 'retreat';
    message: string;
    x?: number;
    z?: number;
    playerId?: string;
    timestamp: number;
  };
}
