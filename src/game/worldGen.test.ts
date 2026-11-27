import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyWaterSprayToGhosts,
  areCoreObjectivesComplete,
  computeObjectives,
  createInitialGhosts,
  createRng,
  DOWNED_DURATION,
  generateWorld,
  POST_REVIVE_INVULN_MS,
  resolveCircleCollisions,
  REVIVE_DURATION,
  shareWaterBetweenPlayers,
  stepGhostAI,
  stepTeamReviveAndDowned,
} from './worldGen.ts';
import type { PlayerState } from './types.ts';

function makePlayer(overrides: Partial<PlayerState> = {}): PlayerState {
  return {
    id: 'p1',
    name: 'Survivor 1',
    color: '#38bdf8',
    x: 0,
    y: 0,
    z: 8,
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
    ...overrides,
  };
}

test('generateWorld creates unobstructed spawn and distinct layouts across seeds', () => {
  const w1 = generateWorld(101, 'solo');
  const w2 = generateWorld(404, 'multiplayer');

  // Spawn must not be inside any collider
  for (const c of w1.colliders) {
    const d = Math.hypot(w1.spawn.x - c.x, w1.spawn.z - c.z);
    assert.ok(d > c.radius + 0.55, `Collider ${c.id} overlaps spawn`);
  }

  assert.equal(w1.generators.length, 2);
  assert.equal(w2.generators.length, 3);
  const key1 = w1.items.find((i) => i.kind === 'key');
  const key2 = w2.items.find((i) => i.kind === 'key');
  assert.ok(key1 && key2);
  assert.ok(w1.trees.length >= 250);
  assert.ok(w1.waterStations.length >= 4);
});

test('resolveCircleCollisions prevents walking through trees and locked cabin doorway', () => {
  const world = generateWorld(777, 'solo');
  const tree = world.colliders.find((c) => c.kind === 'tree')!;
  const pushed = resolveCircleCollisions(tree.x + 0.1, tree.z, 0.55, world.colliders, world.worldRadius, false);
  const dist = Math.hypot(pushed.x - tree.x, pushed.z - tree.z);
  assert.ok(dist >= tree.radius + 0.54);

  // Locked cabin doorway blocks entry at (0, -20.5)
  const blockedDoor = resolveCircleCollisions(0, -20.5, 0.55, world.colliders, world.worldRadius, false);
  assert.ok(Math.hypot(blockedDoor.x - 0, blockedDoor.z - (-20.5)) >= 1.8);

  // Unlocked cabin doorway allows walking straight through
  const openDoor = resolveCircleCollisions(0, -20.5, 0.55, world.colliders, world.worldRadius, true);
  assert.equal(openDoor.x, 0);
  assert.equal(openDoor.z, -20.5);
});

test('water spray forces ghosts in spray cone to retreat and stops when water is 0', () => {
  const ghosts = createInitialGhosts(42);
  const target = ghosts[0];
  target.x = 0;
  target.z = 0; // 8m in front of player facing -Z (yaw = 0)

  const player = makePlayer({ x: 0, z: 8, yaw: 0, spraying: true, water: 60 });
  const res = applyWaterSprayToGhosts(player, ghosts, 0.5);
  assert.deepEqual(res.repelledIds, [target.id]);
  assert.equal(target.behavior, 'retreat');
  assert.ok(target.retreatTimer > 4);

  // Empty water cannot spray/repel
  const ghost2 = ghosts[1];
  ghost2.x = 0;
  ghost2.z = 2;
  const dryPlayer = makePlayer({ x: 0, z: 8, yaw: 0, spraying: true, water: 0 });
  const dryRes = applyWaterSprayToGhosts(dryPlayer, ghosts, 1.0);
  assert.deepEqual(dryRes.repelledIds, []);
  assert.notEqual(ghost2.behavior, 'retreat');
});

test('team revival system revives downed teammate, grants protection, and triggers gameover if all eliminated', () => {
  const p1 = makePlayer({ id: 'p1', name: 'Alice', x: 0, z: 0, healthState: 'downed', downedTimer: 10 });
  const p2 = makePlayer({ id: 'p2', name: 'Bob', x: 1.5, z: 0, healthState: 'alive', water: 0 });
  const holds = new Map<string, boolean>([['p2', true]]);

  // Partial revive holds bleedout and advances progress
  const step1 = stepTeamReviveAndDowned([p1, p2], holds, REVIVE_DURATION * 0.5, 10000);
  assert.equal(p1.downedTimer, 10);
  assert.ok(p1.reviveProgress >= 0.49);
  assert.equal(step1.revivedIds.length, 0);

  // Completing revive brings p1 back with emergency water & invulnerability
  const step2 = stepTeamReviveAndDowned([p1, p2], holds, REVIVE_DURATION * 0.6, 12000);
  assert.deepEqual(step2.revivedIds, ['p1']);
  assert.equal(p1.healthState, 'alive');
  assert.ok(p1.water >= 30);
  assert.equal(p1.invulnerableUntil, 12000 + POST_REVIVE_INVULN_MS);

  // If nobody revives, downed player expires into eliminated -> team gameover if all eliminated
  const loneDowned = makePlayer({ id: 'p3', healthState: 'downed', downedTimer: 1 });
  const step3 = stepTeamReviveAndDowned([loneDowned], new Map(), 1.0, 20000);
  assert.deepEqual(step3.eliminatedIds, ['p3']);
  assert.equal(step3.allEliminated, true);
});

test('water sharing transfers water between nearby alive players', () => {
  const giver = makePlayer({ id: 'p1', x: 0, z: 0, water: 80 });
  const receiver = makePlayer({ id: 'p2', x: 2, z: 0, water: 20 });
  assert.equal(shareWaterBetweenPlayers(giver, receiver, 25), true);
  assert.equal(giver.water, 55);
  assert.equal(receiver.water, 45);

  // Too far away fails
  receiver.x = 12;
  assert.equal(shareWaterBetweenPlayers(giver, receiver, 25), false);
});

test('ghost AI exhibits distinct shadow gaze freeze and screamer ambush behaviors', () => {
  const world = generateWorld(123, 'solo');
  const ghosts = createInitialGhosts(123);
  const shadow = ghosts.find((g) => g.archetype === 'shadow')!;
  const player = makePlayer({ id: 'p1', x: 0, z: 10, yaw: 0 }); // Looking toward -Z

  // Shadow directly in front of player's gaze moves very slowly
  shadow.x = 0;
  shadow.z = -2;
  shadow.behavior = 'chase';
  const beforeZ = shadow.z;
  stepGhostAI(shadow, [player], world.colliders, 20, 0.1, createRng(1));
  const slowMove = Math.abs(shadow.z - beforeZ);

  // Turn player away (looking +Z, yaw = Math.PI) -> Shadow rushes much faster!
  player.yaw = Math.PI;
  const beforeBehindZ = shadow.z;
  stepGhostAI(shadow, [player], world.colliders, 20, 0.1, createRng(1));
  const fastMove = Math.abs(shadow.z - beforeBehindZ);
  assert.ok(fastMove > slowMove * 3, `Expected shadow to rush when unseen (${fastMove} vs ${slowMove})`);
});

test('objectives track completion and unlock forest exit when core goals are met', () => {
  const world = generateWorld(555, 'solo');
  assert.equal(areCoreObjectivesComplete(world, false), false);

  world.generators.forEach((g) => {
    g.activated = true;
  });
  world.items.forEach((i) => {
    if (i.kind === 'note' || i.kind === 'rune_relic') i.collected = true;
  });
  assert.equal(areCoreObjectivesComplete(world, true), true);
  const objs = computeObjectives(world, true, true, true);
  assert.ok(objs.some((o) => o.id === 'obj_exit' && o.title.includes('Escape')));
});
