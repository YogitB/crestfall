import { describe, expect, it } from 'vitest';
import { driveAxes, orbitDelta, yawRate, type RawDrive } from '../src/input/axes';
import { createPhysicsWorld, createTerrainBody } from '../src/terrain/collider';
import { CAMP, terrainHeight } from '../src/terrain/world';
import { Rig, sampleWheel } from '../src/vehicle/rig';
import { vehicleById } from '../src/vehicle/specs';
import { zeroUpgrades } from '../src/vehicle/upgrades';

const idle: RawDrive = {
  keyForward: 0,
  keyBack: 0,
  keyLeft: 0,
  keyRight: 0,
  touchX: 0,
  touchY: 0,
  touchGas: 0,
  touchBrake: 0,
  padX: 0,
  padY: 0,
  padGas: 0,
  padBrake: 0,
};

function wrap(angle: number): number {
  let value = angle;
  while (value > Math.PI) value -= Math.PI * 2;
  while (value < -Math.PI) value += Math.PI * 2;
  return value;
}

describe('input mapping', () => {
  it('maps W forward and S backward', () => {
    expect(driveAxes({ ...idle, keyForward: 1 }).throttle).toBe(1);
    expect(driveAxes({ ...idle, keyBack: 1 }).throttle).toBe(-1);
  });

  it('maps A to the driver left and D to the driver right', () => {
    expect(driveAxes({ ...idle, keyLeft: 1 }).steerRight).toBe(-1);
    expect(driveAxes({ ...idle, keyRight: 1 }).steerRight).toBe(1);
  });

  it('maps the gamepad stick and triggers the same way', () => {
    expect(driveAxes({ ...idle, padX: 0.8 }).steerRight).toBeCloseTo(0.8);
    expect(driveAxes({ ...idle, padX: -1 }).steerRight).toBe(-1);
    expect(driveAxes({ ...idle, padY: -1 }).throttle).toBe(1);
    expect(driveAxes({ ...idle, padGas: 1 }).throttle).toBe(1);
    expect(driveAxes({ ...idle, padBrake: 1 }).throttle).toBe(-1);
  });

  it('maps the touch stick with up as forward and right as right', () => {
    expect(driveAxes({ ...idle, touchX: 0.5, touchY: -0.8 }).throttle).toBeCloseTo(0.8);
    expect(driveAxes({ ...idle, touchX: 0.7, touchY: 0.2 }).steerRight).toBeCloseTo(0.7);
  });

  it('turns left for an A input, including while reversing, and eases off at speed', () => {
    expect(yawRate(-1, 2)).toBeGreaterThan(0);
    expect(yawRate(1, 2)).toBeLessThan(0);
    expect(yawRate(-1, -8)).toBeGreaterThan(0);
    expect(Math.abs(yawRate(1, 0))).toBeGreaterThan(Math.abs(yawRate(1, 20)));
  });

  it('orbits right when the mouse drags right, and looks up when it drags up', () => {
    expect(orbitDelta(12, 0, false).yaw).toBeGreaterThan(0);
    expect(orbitDelta(0, -10, false).pitch).toBeLessThan(0);
    expect(orbitDelta(0, -10, true).pitch).toBeGreaterThan(0);
  });
});

describe('the truck follows those axes', () => {
  const spec = vehicleById('trail-wren');
  if (!spec) throw new Error('missing wren');

  function fresh() {
    const world = createPhysicsWorld();
    const terrain = createTerrainBody(world);
    const rig = new Rig(
      world,
      spec!,
      zeroUpgrades(),
      CAMP.x,
      terrainHeight(CAMP.x, CAMP.z) + 2.2,
      CAMP.z,
      CAMP.yaw,
    );
    const base = {
      throttle: 0, steerRight: 0, brake: 0, handbrake: false,
      lowRange: false, frontLock: false, rearLock: false, psi: 22,
    };
    for (let i = 0; i < 70; i++) {
      rig.apply(base, rig.contacts.map((contact) => sampleWheel(contact, terrain.id)));
      world.step(1 / 60);
      rig.postStep(1 / 60);
      rig.capture();
    }
    return { world, terrain, rig, base };
  }

  it('drives toward the hood and reverses away from it', () => {
    const { world, terrain, rig, base } = fresh();
    const nose = rig.forward();
    const startZ = rig.body.position.z;
    for (let i = 0; i < 120; i++) {
      rig.apply({ ...base, throttle: 1 }, rig.contacts.map((c) => sampleWheel(c, terrain.id)));
      world.step(1 / 60);
      rig.postStep(1 / 60);
      rig.capture();
    }
    const forwardMove = (rig.body.position.z - startZ) * nose.z + (rig.body.position.x - CAMP.x) * nose.x;
    expect(forwardMove).toBeGreaterThan(2);
    rig.place(CAMP.x, terrainHeight(CAMP.x, CAMP.z) + 2.2, CAMP.z, CAMP.yaw);
    for (let i = 0; i < 40; i++) {
      rig.apply(base, rig.contacts.map((c) => sampleWheel(c, terrain.id)));
      world.step(1 / 60);
      rig.postStep(1 / 60);
      rig.capture();
    }
    const backStart = { x: rig.body.position.x, z: rig.body.position.z };
    const backNose = rig.forward();
    for (let i = 0; i < 120; i++) {
      rig.apply({ ...base, throttle: -1 }, rig.contacts.map((c) => sampleWheel(c, terrain.id)));
      world.step(1 / 60);
      rig.postStep(1 / 60);
      rig.capture();
    }
    const reverseMove =
      (rig.body.position.x - backStart.x) * backNose.x + (rig.body.position.z - backStart.z) * backNose.z;
    expect(reverseMove).toBeLessThan(-2);
    rig.destroy();
  });

  it('turns left for steerRight -1 while going forward and while reversing', () => {
    for (const throttle of [0.6, -0.6]) {
      const { world, terrain, rig, base } = fresh();
      const before = Math.atan2(rig.forward().x, rig.forward().z);
      for (let i = 0; i < 50; i++) {
        rig.apply(
          { ...base, throttle, steerRight: -1 },
          rig.contacts.map((c) => sampleWheel(c, terrain.id)),
        );
        world.step(1 / 60);
        rig.postStep(1 / 60);
        rig.capture();
      }
      const after = Math.atan2(rig.forward().x, rig.forward().z);
      expect(wrap(after - before), `throttle ${throttle}`).toBeGreaterThan(0.3);
      rig.destroy();
    }
  });
});
