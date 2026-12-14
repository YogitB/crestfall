import { clamp, lerp } from '../math';

/**
 * One place that decides what "forward" and "left" mean.
 *
 * throttle: +1 drives toward the hood, -1 reverses.
 * steerRight: +1 is the driver's right (D, stick right). -1 is the driver's left (A).
 * A left input turns the truck left from the driver's seat in forward and in reverse.
 * That is a positive yaw (counterclockwise when you look down on the map),
 * and it does not flip sign when the truck is rolling backward.
 */

export interface RawDrive {
  keyForward: number;
  keyBack: number;
  keyLeft: number;
  keyRight: number;
  /** Stick x, right is positive. */
  touchX: number;
  /** Stick y, down is positive (screen space). */
  touchY: number;
  touchGas: number;
  touchBrake: number;
  /** Gamepad left stick. Right is positive, down is positive. */
  padX: number;
  padY: number;
  padGas: number;
  padBrake: number;
}

export interface DriveAxes {
  throttle: number;
  steerRight: number;
}

export function driveAxes(raw: RawDrive): DriveAxes {
  let throttle = raw.keyForward - raw.keyBack;
  let steerRight = raw.keyRight - raw.keyLeft;

  const touch = Math.hypot(raw.touchX, raw.touchY) > 0.12;
  if (touch) {
    steerRight = raw.touchX;
    throttle = -raw.touchY;
  }
  if (raw.touchGas > 0.05) throttle = Math.max(throttle, raw.touchGas);
  if (raw.touchBrake > 0.05 && raw.touchGas < 0.05 && !raw.keyForward) {
    throttle = Math.min(throttle, -raw.touchBrake);
  }

  if (Math.abs(raw.padX) > 0.15) steerRight = raw.padX;
  if (raw.padY < -0.15) throttle = Math.max(throttle, -raw.padY);
  if (raw.padGas > 0.05) throttle = Math.max(throttle, raw.padGas);
  if (raw.padBrake > 0.05 && raw.padGas < 0.05) throttle = Math.min(throttle, -raw.padBrake);

  return {
    throttle: clamp(throttle, -1, 1),
    steerRight: clamp(steerRight, -1, 1),
  };
}

/**
 * Radians per second around world up. Positive is a left turn from the driver's seat.
 * Slow speeds get a quicker wheel so a crawler can pivot. It never flips in reverse.
 */
export function yawRate(steerRight: number, speedMs: number): number {
  const pace = clamp(Math.abs(speedMs) / 14, 0, 1);
  const radPerSec = lerp(1.05, 0.38, pace);
  return -clamp(steerRight, -1, 1) * radPerSec;
}

/**
 * Positive cannon steering on this truck yaws the nose left, which is
 * negative steerRight. Speed cuts the angle so a fast truck does not spin.
 */
export function wheelSteerRadians(steerRight: number, speedMs: number): number {
  const pace = clamp(Math.abs(speedMs) / 18, 0, 1);
  const limit = lerp(0.4, 0.15, pace);
  return -clamp(steerRight, -1, 1) * limit;
}

/**
 * Mouse drag for the orbit camera.
 * Dragging right swings the camera to the right. With invert Y off, dragging up looks up.
 */
export function orbitDelta(dx: number, dy: number, invertY: boolean): { yaw: number; pitch: number } {
  return {
    yaw: dx * 0.0045,
    pitch: (invertY ? -dy : dy) * 0.0032,
  };
}
