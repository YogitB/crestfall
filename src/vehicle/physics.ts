import { clamp, lerp } from '../math';
import type { Surface } from '../terrain/world';

/**
 * Traction math for Crestfall.
 *
 * The cannon-es raycast vehicle already applies a force at each wheel.
 * These helpers decide how large that force is allowed to be. They are
 * pure so the muddy, locked-diff, aired-down behavior can be unit tested
 * without starting the 3D world.
 */

export const PSI_MIN = 10;
export const PSI_MAX = 36;
export const PSI_DEFAULT = 22;

/** How far a snorkel raises the intake above the stock air inlet. */
export const SNORKEL_BONUS = 1.3;

/**
 * Grip multipliers by surface. 1 is a firm dirt track.
 * Mud and snow are where diffs, momentum, and the winch matter.
 */
export const SURFACE_GRIP: Record<Surface, number> = {
  rock: 1.08,
  dirt: 1,
  grass: 0.9,
  sand: 0.58,
  snow: 0.46,
  mud: 0.3,
  water: 0.38,
};

export interface PressureModifiers {
  /** Multiplier on tire grip. Lower pressure = a bigger contact patch. */
  grip: number;
  /** Extra deceleration (scales with speed) from a soft, draggy tire. */
  drag: number;
  /** Fraction of the vehicle's normal top speed. */
  topSpeed: number;
}

/** Aired-down tires hold better and stop being fast. Street pressure does the opposite. */
export function pressureModifiers(psi: number): PressureModifiers {
  const t = clamp((psi - PSI_MIN) / (PSI_MAX - PSI_MIN), 0, 1);
  return {
    grip: lerp(1.34, 0.86, t),
    drag: lerp(0.2, 0.035, t),
    topSpeed: lerp(0.68, 1, t),
  };
}

export function tireGrip(surface: Surface, psi: number, inContact: boolean): number {
  if (!inContact) return 0;
  return SURFACE_GRIP[surface] * pressureModifiers(psi).grip;
}

export interface AxleSplit {
  left: number;
  right: number;
}

/**
 * Split one axle's requested torque across its two tires.
 *
 * An open diff equalizes torque, and the tire with less grip sets the
 * limit for both. A wheel in the air (grip 0) makes the whole axle useless.
 * A locker lets the tire that still has ground take the torque the other
 * one cannot use.
 *
 * `gripLeft` and `gripRight` are 0..1 fractions of how much of its half
 * of the torque that tire can actually put down.
 */
export function axleTorqueSplit(
  requestedTorque: number,
  gripLeft: number,
  gripRight: number,
  locked: boolean,
): AxleSplit {
  const torque = Math.max(0, requestedTorque);
  const leftGrip = clamp(gripLeft, 0, 1);
  const rightGrip = clamp(gripRight, 0, 1);
  if (torque === 0) return { left: 0, right: 0 };

  if (locked) {
    const sum = leftGrip + rightGrip;
    if (sum <= 0) return { left: 0, right: 0 };
    return {
      left: torque * (leftGrip / sum),
      right: torque * (rightGrip / sum),
    };
  }

  const weaker = Math.min(leftGrip, rightGrip);
  const each = torque * 0.5 * weaker;
  return { left: each, right: each };
}

export interface GearRange {
  /** Multiplier on engine force. */
  force: number;
  /** Multiplier on top speed. */
  speed: number;
}

/** Low range is the crawler gear: more force, much less speed. */
export function gearRange(low: boolean): GearRange {
  return low ? { force: 2.4, speed: 0.38 } : { force: 1, speed: 1 };
}

export function isEngineStalled(depth: number, intake: number, hasSnorkel: boolean): boolean {
  const limit = intake + (hasSnorkel ? SNORKEL_BONUS : 0);
  return depth > limit;
}

/** Deceleration (m/s^2) from mud. Deeper and faster means more drag. */
export function mudDragAccel(speed: number, mud: number): number {
  const depth = clamp(mud, 0, 1);
  if (depth <= 0) return 0;
  return depth * (1.6 + Math.abs(speed) * 1.35);
}

/** Deceleration from driving through water that has not yet killed the engine. */
export function waterDragAccel(depth: number, speed: number): number {
  if (depth <= 0.05) return 0;
  return clamp(depth, 0, 3) * (1.2 + Math.abs(speed) * 0.85);
}

export function pressureDragAccel(psi: number, speed: number): number {
  return pressureModifiers(psi).drag * Math.abs(speed);
}

export interface LongitudinalInput {
  /** -1 reverse, 0 coast, +1 full throttle. */
  throttle: number;
  /** 0..1 foot brake. */
  brake: number;
  handbrake: boolean;
  /** Signed speed along the nose, m/s. Positive is forward. */
  speed: number;
  engineForce: number;
  brakeForce: number;
  maxSpeed: number;
  stalled: boolean;
}

export interface LongitudinalForces {
  /** Signed force for applyEngineForce. Positive drives forward. */
  engine: number;
  /** Foot-brake impulse scale passed to every wheel. */
  brake: number;
  /** Extra brake on the rear axle only. */
  handbrake: number;
}

/**
 * Throttle, brake, reverse, and the speed limiter.
 * Pressing the brake while still rolling forward stops you before reverse engages,
 * which is how a real gearbox feels and keeps the truck from jerking.
 */
export function longitudinalForces(input: LongitudinalInput): LongitudinalForces {
  const throttle = clamp(input.throttle, -1, 1);
  const pedal = clamp(input.brake, 0, 1);
  let engine = 0;
  let brake = pedal * input.brakeForce;

  if (!input.stalled) {
    const wantsReverse = throttle < -0.05;
    const movingForward = input.speed > 0.9;
    if (wantsReverse && movingForward) {
      brake = Math.max(brake, Math.abs(throttle) * input.brakeForce);
    } else if (throttle > 0.05 && input.speed < input.maxSpeed) {
      engine = throttle * input.engineForce;
    } else if (throttle < -0.05 && input.speed > -input.maxSpeed * 0.45) {
      engine = throttle * input.engineForce * 0.72;
    }
  }

  if (input.speed > input.maxSpeed) {
    engine = Math.min(0, engine);
    brake += (input.speed - input.maxSpeed) * input.brakeForce * 0.35;
  }

  const handbrake = input.handbrake ? input.brakeForce * 1.8 : 0;
  return { engine, brake, handbrake };
}

/** Steering angle in radians. High speed gives you less lock so the truck does not spin out. */
export function steerAngle(steer: number, speed: number, maxSteer = 0.46): number {
  const t = clamp(Math.abs(speed) / 18, 0, 1);
  const limit = lerp(maxSteer, maxSteer * 0.32, t);
  return clamp(steer, -1, 1) * limit;
}

/** Fake tachometer in 0..1 for the engine sound. Not a real gearbox. */
export function engineRpm(options: {
  speed: number;
  throttle: number;
  lowRange: boolean;
  stalled: boolean;
  maxSpeed: number;
}): number {
  if (options.stalled) return 0;
  const speedN = clamp(Math.abs(options.speed) / Math.max(1, options.maxSpeed), 0, 1);
  const idle = 0.15;
  const spun = idle + speedN * 0.62 + Math.abs(options.throttle) * 0.3;
  return clamp(spun * (options.lowRange ? 0.82 : 1), 0, 1);
}

export function signedSpeed(
  vx: number,
  vy: number,
  vz: number,
  fx: number,
  fy: number,
  fz: number,
): number {
  return vx * fx + vy * fy + vz * fz;
}
