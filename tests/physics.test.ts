import { describe, expect, it } from 'vitest';
import { cableSag, reelIn, winchTension } from '../src/winch/cable';
import {
  PSI_MAX,
  PSI_MIN,
  SNORKEL_BONUS,
  axleTorqueSplit,
  engineRpm,
  gearRange,
  isEngineStalled,
  longitudinalForces,
  mudDragAccel,
  pressureDragAccel,
  pressureModifiers,
  signedSpeed,
  steerAngle,
  tireGrip,
  waterDragAccel,
} from '../src/vehicle/physics';

describe('differentials', () => {
  it('gives each tire half the torque when both have full grip', () => {
    const open = axleTorqueSplit(100, 1, 1, false);
    const locked = axleTorqueSplit(100, 1, 1, true);
    expect(open.left).toBeCloseTo(50);
    expect(open.right).toBeCloseTo(50);
    expect(locked.left).toBeCloseTo(50);
    expect(locked.right).toBeCloseTo(50);
  });

  it('starves an open axle when one tire is in the air', () => {
    const open = axleTorqueSplit(100, 0, 1, false);
    expect(open.left).toBe(0);
    expect(open.right).toBe(0);
  });

  it('sends all the torque to the tire that still has ground when the diff is locked', () => {
    const locked = axleTorqueSplit(100, 0, 1, true);
    expect(locked.left).toBeCloseTo(0);
    expect(locked.right).toBeCloseTo(100);
  });

  it('limits an open diff to the weaker tire', () => {
    const split = axleTorqueSplit(100, 0.4, 1, false);
    expect(split.left).toBeCloseTo(20);
    expect(split.right).toBeCloseTo(20);
  });
});

describe('tire pressure', () => {
  it('trades speed for grip as the tires are aired down', () => {
    const low = pressureModifiers(PSI_MIN);
    const high = pressureModifiers(PSI_MAX);
    expect(low.grip).toBeGreaterThan(high.grip);
    expect(low.topSpeed).toBeLessThan(high.topSpeed);
    expect(low.drag).toBeGreaterThan(high.drag);
    expect(pressureDragAccel(PSI_MIN, 10)).toBeGreaterThan(pressureDragAccel(PSI_MAX, 10));
  });

  it('gives no grip to a tire that is off the ground', () => {
    expect(tireGrip('rock', 12, false)).toBe(0);
    expect(tireGrip('mud', 12, true)).toBeLessThan(tireGrip('dirt', 12, true));
    expect(tireGrip('dirt', PSI_MIN, true)).toBeGreaterThan(tireGrip('dirt', PSI_MAX, true));
  });
});

describe('range, water, and mud', () => {
  it('makes low range stronger and slower', () => {
    expect(gearRange(true).force).toBeGreaterThan(gearRange(false).force);
    expect(gearRange(true).speed).toBeLessThan(gearRange(false).speed);
  });

  it('stalls a stock intake in water a snorkel can still breathe', () => {
    const intake = 0.5;
    expect(isEngineStalled(intake + 0.05, intake, false)).toBe(true);
    expect(isEngineStalled(intake + 0.05, intake, true)).toBe(false);
    expect(isEngineStalled(intake + SNORKEL_BONUS + 0.05, intake, true)).toBe(true);
    expect(isEngineStalled(0.2, intake, false)).toBe(false);
  });

  it('drags harder in deeper mud and deeper water', () => {
    expect(mudDragAccel(4, 0)).toBe(0);
    expect(mudDragAccel(4, 1)).toBeGreaterThan(mudDragAccel(4, 0.3));
    expect(mudDragAccel(6, 1)).toBeGreaterThan(mudDragAccel(2, 1));
    expect(waterDragAccel(0, 5)).toBe(0);
    expect(waterDragAccel(1.2, 5)).toBeGreaterThan(waterDragAccel(0.2, 5));
  });
});

describe('driver inputs', () => {
  const base = {
    throttle: 1,
    brake: 0,
    handbrake: false,
    speed: 0,
    engineForce: 1000,
    brakeForce: 80,
    maxSpeed: 20,
    stalled: false,
  };

  it('drives forward, coasts at the limiter, and brakes before reverse', () => {
    expect(longitudinalForces(base).engine).toBe(1000);
    expect(longitudinalForces({ ...base, stalled: true }).engine).toBe(0);
    expect(longitudinalForces({ ...base, speed: 20 }).engine).toBe(0);
    const stopping = longitudinalForces({ ...base, throttle: -1, speed: 6 });
    expect(stopping.engine).toBe(0);
    expect(stopping.brake).toBeGreaterThan(0);
    expect(longitudinalForces({ ...base, throttle: -1, speed: 0 }).engine).toBeLessThan(0);
  });

  it('reduces steering lock as speed rises', () => {
    expect(Math.abs(steerAngle(1, 0))).toBeGreaterThan(Math.abs(steerAngle(1, 18)));
  });

  it('reads speed along the nose and drops rpm when the engine stalls', () => {
    expect(signedSpeed(0, 0, -4, 0, 0, -1)).toBeCloseTo(4);
    expect(signedSpeed(0, 0, 4, 0, 0, -1)).toBeCloseTo(-4);
    expect(engineRpm({ speed: 0, throttle: 0, lowRange: false, stalled: true, maxSpeed: 20 })).toBe(0);
    expect(
      engineRpm({ speed: 10, throttle: 1, lowRange: false, stalled: false, maxSpeed: 20 }),
    ).toBeGreaterThan(engineRpm({ speed: 0, throttle: 0, lowRange: false, stalled: false, maxSpeed: 20 }));
  });
});

describe('winch cable', () => {
  it('pulls only when the cable is tight, and never past the winch rating', () => {
    expect(winchTension(10, 10, 200, 5000)).toBe(0);
    expect(winchTension(12, 10, 200, 5000)).toBe(400);
    expect(winchTension(80, 2, 200, 5000)).toBe(5000);
  });

  it('reels in down to a minimum length and sags when there is slack', () => {
    expect(reelIn(10, 4, 0.5, 3)).toBe(8);
    expect(reelIn(3.2, 4, 1, 3)).toBe(3);
    expect(cableSag(8, 12)).toBeGreaterThan(cableSag(12, 12));
  });
});
