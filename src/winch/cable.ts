import { clamp } from '../math';

/**
 * A winch cable is a spring that only pulls.
 * `restLength` shrinks while the motor is reeling in. When the cable is
 * shorter than the distance to the anchor it goes tight and the force
 * climbs, up to the winch's max pull. Slack cable pulls with nothing.
 */

export function winchTension(
  distance: number,
  restLength: number,
  stiffness: number,
  maxForce: number,
): number {
  const stretch = distance - restLength;
  if (stretch <= 0) return 0;
  return Math.min(maxForce, stretch * stiffness);
}

export function reelIn(restLength: number, rate: number, dt: number, minLength: number): number {
  return Math.max(minLength, restLength - Math.max(0, rate) * Math.max(0, dt));
}

/** How much the drawn cable should sag, in meters. Tight cable hangs less. */
export function cableSag(distance: number, restLength: number): number {
  const slack = Math.max(0, restLength - distance);
  return clamp(slack * 0.35 + Math.min(distance * 0.015, 0.55), 0, 2.5);
}
