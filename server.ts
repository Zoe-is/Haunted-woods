import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import type {
  GhostState,
  PlayerState,
  RoomStatePayload,
  RoomSummary,
  WorldLayout,
} from './src/game/types.ts';
import {
  applyWaterSprayToGhosts,
  areCoreObjectivesComplete,
  computeObjectives,
  createInitialGhosts,
  createRng,
  DOWNED_DURATION,
  generateWorld,
  groundHeightAt,
  resolveCircleCollisions,
  shareWaterBetweenPlayers,
  stepGhostAI,
  stepTeamReviveAndDowned,
  WATER_SPRAY_DRAIN_PER_SEC,
} from './src/game/worldGen.ts';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = 3000;
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

const PLAYER_COLORS = ['#38bdf8', '#f59e0b', '#34d399', '#f472b6'];

interface SessionClaims {
  id: string;
  name: string;
  email?: string;
  provider: 'google' | 'guest';
  exp: number;
}

function signSessionToken(claims: Omit<SessionClaims, 'exp'>): string {
  const full: SessionClaims = {
    ...claims,
    exp: Date.now() + 1000 * 60 * 60 * 12,
  };
  const payload = Buffer.from(JSON.stringify(full)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(token: string): SessionClaims | null {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const expected = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as SessionClaims;
    if (!parsed.id || !parsed.name || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

interface ConnectedClient {
  ws: WebSocket;
  user: SessionClaims | null;
  roomId: string | null;
}

interface ActiveRoom {
  id: string;
  name: string;
  hostId: string;
  hostName: string;
  status: 'waiting' | 'playing' | 'victory' | 'gameover';
  seed: number;
  layout: WorldLayout;
  elapsedSeconds: number;
  players: Map<string, PlayerState>;
  reviveHolds: Map<string, boolean>;
  ghosts: GhostState[];
  cabinUnlocked: boolean;
  exitUnlocked: boolean;
  outcomeReason: string;
  ghostsRepelled: number;
  noiseSource: { x: number; z: number; until: number } | null;
  recentEvent: RoomStatePayload['recentEvent'];
  rng: () => number;
}

const rooms = new Map<string, ActiveRoom>();
const clients = new Set<ConnectedClient>();

function sanitizeName(raw: unknown, fallback = 'Survivor'): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/[^a-zA-Z0-9 _\-]/g, '').trim().slice(0, 24);
  return cleaned.length >= 2 ? cleaned : fallback;
}

function createRoomObject(host: SessionClaims, roomName: string, seedInput?: number): ActiveRoom {
  const id = crypto.randomBytes(3).toString('hex').toUpperCase();
  const seed =
    typeof seedInput === 'number' && Number.isFinite(seedInput)
      ? Math.floor(seedInput)
      : Math.floor(Math.random() * 900000) + 100000;
  const layout = generateWorld(seed, 'multiplayer');
  const room: ActiveRoom = {
    id,
    name: sanitizeName(roomName, `${host.name}'s Forest`),
    hostId: host.id,
    hostName: host.name,
    status: 'waiting',
    seed,
    layout,
    elapsedSeconds: 0,
    players: new Map(),
    reviveHolds: new Map(),
    ghosts: createInitialGhosts(seed),
    cabinUnlocked: false,
    exitUnlocked: false,
    outcomeReason: '',
    ghostsRepelled: 0,
    noiseSource: null,
    recentEvent: undefined,
    rng: createRng(seed + 7),
  };
  rooms.set(id, room);
  return room;
}

function addPlayerToRoom(room: ActiveRoom, user: SessionClaims): PlayerState {
  const existing = room.players.get(user.id);
  if (existing) {
    existing.connected = true;
    return existing;
  }
  const idx = room.players.size % PLAYER_COLORS.length;
  const offsetX = (idx - 1.5) * 1.4;
  const spawnX = room.layout.spawn.x + offsetX;
  const spawnZ = room.layout.spawn.z + 1.2;
  const p: PlayerState = {
    id: user.id,
    name: user.name,
    color: PLAYER_COLORS[idx],
    x: spawnX,
    y: groundHeightAt(spawnX, spawnZ),
    z: spawnZ,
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
  room.players.set(user.id, p);
  return p;
}

function resetRoomForMatch(room: ActiveRoom, newSeed?: number): void {
  const seed = newSeed ?? Math.floor(Math.random() * 900000) + 100000;
  room.seed = seed;
  room.layout = generateWorld(seed, 'multiplayer');
  room.ghosts = createInitialGhosts(seed);
  room.rng = createRng(seed + 7);
  room.elapsedSeconds = 0;
  room.cabinUnlocked = false;
  room.exitUnlocked = false;
  room.outcomeReason = '';
  room.ghostsRepelled = 0;
  room.noiseSource = null;
  room.recentEvent = undefined;
  room.reviveHolds.clear();
  room.status = 'playing';

  let idx = 0;
  for (const player of room.players.values()) {
    const offsetX = (idx - 1.5) * 1.4;
    player.x = room.layout.spawn.x + offsetX;
    player.z = room.layout.spawn.z + 1.2;
    player.y = groundHeightAt(player.x, player.z);
    player.yaw = 0;
    player.pitch = 0;
    player.water = 100;
    player.spraying = false;
    player.sprinting = false;
    player.healthState = 'alive';
    player.downedTimer = 0;
    player.reviveProgress = 0;
    player.revivedBy = null;
    player.invulnerableUntil = Date.now() + 4000;
    player.hasKey = false;
    idx++;
  }
}

function serializeRoomState(room: ActiveRoom): RoomStatePayload {
  const playersArr = Array.from(room.players.values());
  const anyKey = playersArr.some((p) => p.hasKey);
  return {
    roomId: room.id,
    roomName: room.name,
    hostId: room.hostId,
    status: room.status,
    seed: room.seed,
    elapsedSeconds: room.elapsedSeconds,
    players: playersArr,
    ghosts: room.ghosts,
    generators: room.layout.generators,
    items: room.layout.items,
    waterStations: room.layout.waterStations,
    cabinUnlocked: room.cabinUnlocked,
    exitUnlocked: room.exitUnlocked,
    objectives: computeObjectives(room.layout, anyKey, room.cabinUnlocked, room.exitUnlocked),
    outcomeReason: room.outcomeReason,
    ghostsRepelled: room.ghostsRepelled,
    recentEvent: room.recentEvent,
  };
}

function broadcastRoom(room: ActiveRoom): void {
  const payload = JSON.stringify({ type: 'room_state', state: serializeRoomState(room) });
  for (const client of clients) {
    if (client.roomId === room.id && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(payload);
    }
  }
}

function removeClientFromRoom(client: ConnectedClient): void {
  if (!client.roomId || !client.user) return;
  const room = rooms.get(client.roomId);
  client.roomId = null;
  if (!room) return;

  room.players.delete(client.user.id);
  room.reviveHolds.delete(client.user.id);

  if (room.players.size === 0) {
    rooms.delete(room.id);
    return;
  }

  if (room.hostId === client.user.id) {
    const nextHost = room.players.values().next().value;
    if (nextHost) {
      room.hostId = nextHost.id;
      room.hostName = nextHost.name;
    }
  }
  broadcastRoom(room);
}

// 15 Hz Authoritative Multiplayer Simulation Loop
const TICK_MS = 66;
setInterval(() => {
  const dt = TICK_MS / 1000;
  const now = Date.now();

  for (const room of rooms.values()) {
    if (room.status !== 'playing') continue;

    room.elapsedSeconds += dt;
    const playersArr = Array.from(room.players.values());

    // Drain water for spraying players
    for (const p of playersArr) {
      if (p.healthState === 'alive' && p.spraying && p.water > 0) {
        p.water = Math.max(0, p.water - WATER_SPRAY_DRAIN_PER_SEC * dt);
        if (p.water <= 0) p.spraying = false;
        const { repelledIds } = applyWaterSprayToGhosts(p, room.ghosts, dt);
        if (repelledIds.length > 0) {
          room.ghostsRepelled += repelledIds.length;
          room.recentEvent = {
            type: 'retreat',
            message: `${p.name} forced a ghost back with water!`,
            x: p.x,
            z: p.z,
            timestamp: now,
          };
        }
      }
    }

    // Active noise source for ghost investigation
    const activeNoise =
      room.noiseSource && now < room.noiseSource.until
        ? { x: room.noiseSource.x, z: room.noiseSource.z }
        : null;

    // Step Ghosts
    for (const ghost of room.ghosts) {
      const { caughtPlayerId, screamerAppeared } = stepGhostAI(
        ghost,
        playersArr,
        room.layout.colliders,
        room.elapsedSeconds,
        dt,
        room.rng,
        activeNoise,
      );

      if (screamerAppeared) {
        room.recentEvent = {
          type: 'whisper',
          message: 'A Banshee Screamer materialized nearby!',
          x: ghost.x,
          z: ghost.z,
          timestamp: now,
        };
      }

      if (caughtPlayerId) {
        const victim = room.players.get(caughtPlayerId);
        if (victim && victim.healthState === 'alive') {
          victim.healthState = 'downed';
          victim.downedTimer = DOWNED_DURATION;
          victim.reviveProgress = 0;
          victim.spraying = false;
          victim.sprinting = false;
          // Push ghost back briefly after downing a survivor so teammates have a fair window
          ghost.behavior = 'retreat';
          ghost.retreatTimer = 3.2;
          room.recentEvent = {
            type: 'jumpscare',
            message: `${victim.name} was downed! Revive them within ${DOWNED_DURATION}s!`,
            playerId: victim.id,
            x: victim.x,
            z: victim.z,
            timestamp: now,
          };
        }
      }
    }

    // Step Downed Timers & Team Reviving
    const reviveResult = stepTeamReviveAndDowned(playersArr, room.reviveHolds, dt, now);
    if (reviveResult.revivedIds.length > 0) {
      const revived = room.players.get(reviveResult.revivedIds[0]);
      room.recentEvent = {
        type: 'revive',
        message: `${revived?.name ?? 'A teammate'} was revived!`,
        playerId: revived?.id,
        x: revived?.x,
        z: revived?.z,
        timestamp: now,
      };
    }

    if (reviveResult.allEliminated) {
      room.status = 'gameover';
      room.outcomeReason = 'All survivors were lost in the Haunted Woods.';
    }

    // Check Objectives & Exit Gate unlock
    if (!room.exitUnlocked && areCoreObjectivesComplete(room.layout, room.cabinUnlocked)) {
      room.exitUnlocked = true;
      room.layout.exitGate.unlocked = true;
      room.recentEvent = {
        type: 'objective',
        message: 'North Forest Gate is UNLOCKED! Escape together!',
        x: room.layout.exitGate.x,
        z: room.layout.exitGate.z,
        timestamp: now,
      };
    }

    broadcastRoom(room);
  }
}, TICK_MS);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/auth/config', (_req, res) => {
    res.json({
      googleClientId: process.env.GOOGLE_CLIENT_ID || null,
    });
  });

  app.post('/api/auth/google', async (req, res) => {
    const { idToken } = req.body ?? {};
    const expectedClientId = process.env.GOOGLE_CLIENT_ID;
    if (!expectedClientId) {
      res.status(400).json({ error: 'Google Sign-In Client ID is not configured on this server.' });
      return;
    }
    if (typeof idToken !== 'string' || idToken.length < 20) {
      res.status(400).json({ error: 'Invalid Google ID token.' });
      return;
    }
    try {
      const verifyUrl = `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`;
      const resp = await fetch(verifyUrl);
      if (!resp.ok) {
        res.status(401).json({ error: 'Google token verification failed.' });
        return;
      }
      const data = (await resp.json()) as Record<string, string>;
      if (data.aud !== expectedClientId || data.email_verified !== 'true') {
        res.status(401).json({ error: 'Google account could not be verified for this app.' });
        return;
      }
      const user = {
        id: `g_${data.sub}`,
        name: sanitizeName(data.name || data.email?.split('@')[0], 'Survivor'),
        email: data.email,
        provider: 'google' as const,
      };
      const token = signSessionToken(user);
      res.json({ user: { ...user, token } });
    } catch {
      res.status(500).json({ error: 'Unable to verify Google Sign-In.' });
    }
  });

  app.post('/api/auth/session', (req, res) => {
    const name = sanitizeName(req.body?.name, '');
    if (!name || name.length < 2) {
      res.status(400).json({ error: 'Enter a survivor name (at least 2 characters).' });
      return;
    }
    const user = {
      id: `s_${crypto.randomBytes(6).toString('hex')}`,
      name,
      provider: 'guest' as const,
    };
    const token = signSessionToken(user);
    res.json({ user: { ...user, token } });
  });

  app.get('/api/rooms', (_req, res) => {
    const list: RoomSummary[] = [];
    for (const room of rooms.values()) {
      if (room.status === 'waiting' || room.status === 'playing') {
        list.push({
          id: room.id,
          name: room.name,
          hostName: room.hostName,
          playerCount: room.players.size,
          maxPlayers: 4,
          status: room.status === 'waiting' ? 'waiting' : 'playing',
          seed: room.seed,
        });
      }
    }
    res.json({ rooms: list });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const reqUrl = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    if (reqUrl.pathname !== '/ws') {
      return;
    }
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws);
    });
  });

  wss.on('connection', (ws) => {
    const client: ConnectedClient = { ws, user: null, roomId: null };
    clients.add(client);

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString()) as Record<string, unknown>;
      } catch {
        return;
      }

      if (msg.type === 'auth') {
        const claims = verifySessionToken(String(msg.token || ''));
        if (!claims) {
          ws.send(JSON.stringify({ type: 'error', message: 'Invalid or expired session token.' }));
          return;
        }
        client.user = claims;
        ws.send(JSON.stringify({ type: 'auth_ok', userId: claims.id, name: claims.name }));
        return;
      }

      if (!client.user) {
        ws.send(JSON.stringify({ type: 'error', message: 'Authentication required.' }));
        return;
      }

      if (msg.type === 'create_room') {
        removeClientFromRoom(client);
        const room = createRoomObject(
          client.user,
          String(msg.roomName || ''),
          typeof msg.seed === 'number' ? msg.seed : undefined,
        );
        addPlayerToRoom(room, client.user);
        client.roomId = room.id;
        ws.send(JSON.stringify({ type: 'room_joined', roomId: room.id }));
        broadcastRoom(room);
        return;
      }

      if (msg.type === 'join_room') {
        const roomId = String(msg.roomId || '').toUpperCase().trim();
        const room = rooms.get(roomId);
        if (!room) {
          ws.send(JSON.stringify({ type: 'error', message: 'Room not found.' }));
          return;
        }
        if (room.players.size >= 4 && !room.players.has(client.user.id)) {
          ws.send(JSON.stringify({ type: 'error', message: 'Room is full (max 4 players).' }));
          return;
        }
        removeClientFromRoom(client);
        addPlayerToRoom(room, client.user);
        client.roomId = room.id;
        ws.send(JSON.stringify({ type: 'room_joined', roomId: room.id }));
        broadcastRoom(room);
        return;
      }

      if (msg.type === 'leave_room') {
        removeClientFromRoom(client);
        ws.send(JSON.stringify({ type: 'room_left' }));
        return;
      }

      const room = client.roomId ? rooms.get(client.roomId) : undefined;
      if (!room) return;

      if (msg.type === 'start_match' && room.hostId === client.user.id) {
        room.status = 'playing';
        room.elapsedSeconds = 0;
        for (const p of room.players.values()) {
          p.invulnerableUntil = Date.now() + 5000;
        }
        broadcastRoom(room);
        return;
      }

      if (msg.type === 'restart_match' && room.hostId === client.user.id) {
        resetRoomForMatch(room);
        broadcastRoom(room);
        return;
      }

      const player = room.players.get(client.user.id);
      if (!player || room.status !== 'playing') return;

      if (msg.type === 'player_input') {
        room.reviveHolds.set(player.id, Boolean(msg.holdingRevive) && player.healthState === 'alive');
        if (player.healthState !== 'alive') return;

        const nx = typeof msg.x === 'number' && Number.isFinite(msg.x) ? msg.x : player.x;
        const nz = typeof msg.z === 'number' && Number.isFinite(msg.z) ? msg.z : player.z;
        const resolved = resolveCircleCollisions(
          nx,
          nz,
          0.55,
          room.layout.colliders,
          room.layout.worldRadius,
          room.cabinUnlocked,
        );
        player.x = resolved.x;
        player.z = resolved.z;
        player.y = typeof msg.y === 'number' && Number.isFinite(msg.y) ? msg.y : groundHeightAt(resolved.x, resolved.z);
        player.yaw = typeof msg.yaw === 'number' && Number.isFinite(msg.yaw) ? msg.yaw : player.yaw;
        player.pitch = typeof msg.pitch === 'number' && Number.isFinite(msg.pitch) ? msg.pitch : player.pitch;
        player.sprinting = Boolean(msg.sprinting);
        player.spraying = Boolean(msg.spraying) && player.water > 0;
        if (player.sprinting || player.spraying) {
          room.noiseSource = { x: player.x, z: player.z, until: Date.now() + 1200 };
        }
        return;
      }

      if (msg.type === 'share_water' && player.healthState === 'alive') {
        const targetId = String(msg.targetPlayerId || '');
        const receiver = room.players.get(targetId);
        if (receiver && shareWaterBetweenPlayers(player, receiver)) {
          room.recentEvent = {
            type: 'water_share',
            message: `${player.name} shared water with ${receiver.name}`,
            x: player.x,
            z: player.z,
            timestamp: Date.now(),
          };
          broadcastRoom(room);
        }
        return;
      }

      if (msg.type === 'interact' && player.healthState === 'alive') {
        const targetKind = String(msg.targetKind || '');
        const targetId = String(msg.targetId || '');
        const now = Date.now();

        if (targetKind === 'water_station') {
          const station = room.layout.waterStations.find((s) => s.id === targetId);
          if (station && Math.hypot(player.x - station.x, player.z - station.z) <= 4.5) {
            player.water = player.maxWater;
            broadcastRoom(room);
          }
        } else if (targetKind === 'item') {
          const item = room.layout.items.find((i) => i.id === targetId && !i.collected);
          if (item && Math.hypot(player.x - item.x, player.z - item.z) <= 4.2) {
            item.collected = true;
            if (item.kind === 'water_bottle') {
              player.water = Math.min(player.maxWater, player.water + 35);
            } else if (item.kind === 'key') {
              player.hasKey = true;
              room.recentEvent = {
                type: 'objective',
                message: `${player.name} found the Cabin Key!`,
                x: item.x,
                z: item.z,
                timestamp: now,
              };
            } else {
              room.recentEvent = {
                type: 'objective',
                message: `${player.name} recovered ${item.label}!`,
                x: item.x,
                z: item.z,
                timestamp: now,
              };
            }
            broadcastRoom(room);
          }
        } else if (targetKind === 'cabin_door') {
          const anyHasKey = Array.from(room.players.values()).some((p) => p.hasKey);
          if (!room.cabinUnlocked && anyHasKey && Math.hypot(player.x - 0, player.z - (-20.5)) <= 4.8) {
            room.cabinUnlocked = true;
            room.layout.cabins[0].locked = false;
            room.recentEvent = {
              type: 'objective',
              message: `${player.name} unlocked the Ranger Cabin!`,
              x: 0,
              z: -20.5,
              timestamp: now,
            };
            broadcastRoom(room);
          }
        } else if (targetKind === 'generator') {
          const gen = room.layout.generators.find((g) => g.id === targetId && !g.activated);
          if (gen && Math.hypot(player.x - gen.x, player.z - gen.z) <= 4.5) {
            gen.activated = true;
            gen.progress = 1;
            room.noiseSource = { x: gen.x, z: gen.z, until: now + 4500 };
            room.recentEvent = {
              type: 'objective',
              message: `${player.name} powered ${gen.label}!`,
              x: gen.x,
              z: gen.z,
              timestamp: now,
            };
            broadcastRoom(room);
          }
        } else if (targetKind === 'exit_gate') {
          if (
            room.exitUnlocked &&
            Math.hypot(player.x - room.layout.exitGate.x, player.z - room.layout.exitGate.z) <= 5.5
          ) {
            room.status = 'victory';
            room.outcomeReason = 'Your team survived the Haunted Woods and escaped!';
            broadcastRoom(room);
          }
        }
      }
    });

    ws.on('close', () => {
      removeClientFromRoom(client);
      clients.delete(client);
    });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`HAUNTED WOODS server listening on http://localhost:${PORT}`);
  });
}

startServer();
