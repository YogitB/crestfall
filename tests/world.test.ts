import * as CANNON from 'cannon-es';
import { describe, expect, it } from 'vitest';
import { createPhysicsWorld, createTerrainBody } from '../src/terrain/collider';
import { LANDMARKS, TRAILS } from '../src/terrain/map';
import { scatterBoulders, scatterTrees } from '../src/terrain/scatter';
import {
  CAMP,
  LAKE,
  MAP_HALF,
  SNOW_LINE,
  mudFactor,
  riverCenterSamples,
  slopeAt,
  terrainHeight,
  waterDepth,
} from '../src/terrain/world';
import { SNORKEL_BONUS } from '../src/vehicle/physics';
import { Rig, sampleWheel } from '../src/vehicle/rig';
import { vehicleById } from '../src/vehicle/specs';
import { zeroUpgrades } from '../src/vehicle/upgrades';

const intake = vehicleById('trail-wren')?.intake ?? 0.5;

describe('the mountain', () => {
  it('keeps camp dry and flat, the island above the lake, and the peak in the snow', () => {
    const campH = terrainHeight(CAMP.x, CAMP.z);
    expect(waterDepth(CAMP.x, CAMP.z, campH)).toBe(0);
    expect(slopeAt(CAMP.x, CAMP.z)).toBeLessThan(0.08);
    expect(campH).toBeGreaterThan(LAKE.level);

    const island = terrainHeight(LAKE.x, LAKE.z);
    expect(island).toBeGreaterThan(LAKE.level);
    expect(waterDepth(LAKE.x, LAKE.z, island)).toBe(0);

    let peak = 0;
    for (let z = -120; z <= 40; z += 8) {
      for (let x = -80; x <= 80; x += 8) peak = Math.max(peak, terrainHeight(x, z));
    }
    expect(peak).toBeGreaterThan(SNOW_LINE + 20);
  });

  it('has a shallow ford and deeper water a snorkel can still cross', () => {
    const samples = riverCenterSamples(4);
    expect(samples.some((sample) => sample.depth > 0.15 && sample.depth < intake)).toBe(true);
    expect(samples.some((sample) => sample.depth > intake + 0.3 && sample.depth < intake + SNORKEL_BONUS)).toBe(true);

    let deepLake = 0;
    for (let i = 0; i < 10; i++) {
      const ang = (i / 10) * Math.PI * 2;
      const x = LAKE.x + Math.cos(ang) * 18;
      const z = LAKE.z + Math.sin(ang) * 18;
      deepLake = Math.max(deepLake, waterDepth(x, z, terrainHeight(x, z)));
    }
    expect(deepLake).toBeGreaterThan(intake + SNORKEL_BONUS);
  });

  it('places landmarks and trail gates on dry ground inside the map', () => {
    expect(LANDMARKS.length).toBeGreaterThanOrEqual(15);
    expect(LANDMARKS.length).toBeLessThanOrEqual(20);
    expect(TRAILS).toHaveLength(5);
    for (const mark of LANDMARKS) {
      const h = terrainHeight(mark.x, mark.z);
      expect(Math.abs(mark.x), mark.id).toBeLessThan(MAP_HALF - 8);
      expect(Math.abs(mark.z), mark.id).toBeLessThan(MAP_HALF - 8);
      expect(waterDepth(mark.x, mark.z, h), mark.id).toBe(0);
      expect(slopeAt(mark.x, mark.z), mark.id).toBeLessThan(0.8);
    }
    for (const trail of TRAILS) {
      for (const gate of [trail.start, trail.finish]) {
        const h = terrainHeight(gate.x, gate.z);
        expect(waterDepth(gate.x, gate.z, h), trail.id).toBe(0);
        expect(slopeAt(gate.x, gate.z), trail.id).toBeLessThan(0.85);
      }
    }
  });

  it('runs the mud trail through mud and the ford trail through shallow water', () => {
    const mud = TRAILS.find((trail) => trail.id === 'black-mud');
    const ford = TRAILS.find((trail) => trail.id === 'low-ford');
    if (!mud || !ford) throw new Error('missing trails');
    let muddy = 0;
    for (let t = 0; t <= 1; t += 0.1) {
      const x = mud.start.x + (mud.finish.x - mud.start.x) * t;
      const z = mud.start.z + (mud.finish.z - mud.start.z) * t;
      muddy = Math.max(muddy, mudFactor(x, z));
    }
    expect(muddy).toBeGreaterThan(0.45);

    const mx = (ford.start.x + ford.finish.x) / 2;
    const mz = (ford.start.z + ford.finish.z) / 2;
    const depth = waterDepth(mx, mz, terrainHeight(mx, mz));
    expect(depth).toBeGreaterThan(0.12);
    expect(depth).toBeLessThan(intake);

    const glass = TRAILS.find((trail) => trail.id === 'glass-peak');
    if (!glass) throw new Error('missing peak trail');
    const startH = terrainHeight(glass.start.x, glass.start.z);
    const finishH = terrainHeight(glass.finish.x, glass.finish.z);
    expect(finishH).toBeGreaterThan(startH + 8);
    expect(finishH).toBeGreaterThan(SNOW_LINE);
  });
});

describe('heightfield', () => {
  it('matches the height function closely enough to drive on', () => {
    const world = createPhysicsWorld();
    const terrain = createTerrainBody(world);
    world.step(1 / 60);
    const spots = [
      [CAMP.x, CAMP.z],
      [20, 80],
      [0, -40],
      [90, 10],
    ];
    for (const [x, z] of spots) {
      const ground = terrainHeight(x, z);
      const from = new CANNON.Vec3(x, ground + 12, z);
      const to = new CANNON.Vec3(x, ground - 8, z);
      const result = new CANNON.RaycastResult();
      world.raycastClosest(from, to, { skipBackfaces: true }, result);
      expect(result.hasHit).toBe(true);
      expect(result.body).toBe(terrain);
      expect(Math.abs(result.hitPointWorld.y - terrainHeight(x, z))).toBeLessThan(2);
    }
  });
});

describe('the truck on the camp pad', () => {
  it('settles, then drives forward when you give it throttle', () => {
    const spec = vehicleById('trail-wren');
    if (!spec) throw new Error('missing wren');
    const world = createPhysicsWorld();
    const terrain = createTerrainBody(world);
    const rig = new Rig(world, spec, zeroUpgrades(), CAMP.x, terrainHeight(CAMP.x, CAMP.z) + 2.2, CAMP.z, CAMP.yaw);
    const idle = {
      throttle: 0, steerRight: 0, brake: 0, handbrake: false,
      lowRange: false, frontLock: false, rearLock: false, psi: 22,
    };
    for (let i = 0; i < 90; i++) {
      const samples = rig.contacts.map((contact) => sampleWheel(contact, terrain.id));
      rig.apply(idle, samples);
      world.step(1 / 60);
      rig.postStep(1 / 60);
      rig.capture();
    }
    expect(rig.contacts.filter((contact) => contact.inContact).length).toBeGreaterThanOrEqual(3);
    expect(Math.abs(rig.body.position.y - terrainHeight(CAMP.x, CAMP.z))).toBeLessThan(3);
    const start = { x: rig.body.position.x, z: rig.body.position.z };
    const nose = rig.forward();
    for (let i = 0; i < 180; i++) {
      const samples = rig.contacts.map((contact) => sampleWheel(contact, terrain.id));
      rig.apply({ ...idle, throttle: 1 }, samples);
      world.step(1 / 60);
      rig.postStep(1 / 60);
      rig.capture();
    }
    const moved =
      (rig.body.position.x - start.x) * nose.x + (rig.body.position.z - start.z) * nose.z;
    expect(moved).toBeGreaterThan(6);
    const up = new CANNON.Vec3(0, 1, 0);
    rig.body.vectorToWorldFrame(up, up);
    expect(up.y).toBeGreaterThan(0.75);
    rig.destroy();
  });
});

describe('scatter', () => {
  it('plants a forest and keeps trees out of the lake', () => {
    const trees = scatterTrees();
    expect(trees.length).toBeGreaterThan(400);
    expect(trees.length).toBeLessThan(6500);
    for (const tree of trees) {
      expect(waterDepth(tree.x, tree.z, terrainHeight(tree.x, tree.z))).toBeLessThan(0.2);
    }
    const rocks = scatterBoulders();
    expect(rocks.length).toBeGreaterThan(15);
  });
});
