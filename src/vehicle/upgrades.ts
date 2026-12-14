import type { VehicleSpec } from './specs';

export type UpgradeKey = 'lift' | 'tires' | 'snorkel' | 'engine' | 'winch';

export interface UpgradeLevels {
  lift: number;
  tires: number;
  snorkel: number;
  engine: number;
  winch: number;
}

export const UPGRADE_MAX: Record<UpgradeKey, number> = {
  lift: 2,
  tires: 2,
  snorkel: 1,
  engine: 3,
  winch: 2,
};

/** Coin cost of the next level. Index 0 is the price of level 1. */
export const UPGRADE_COST: Record<UpgradeKey, number[]> = {
  lift: [70, 140],
  tires: [80, 150],
  snorkel: [90],
  engine: [100, 180, 260],
  winch: [60, 120],
};

export const UPGRADE_LABEL: Record<UpgradeKey, string> = {
  lift: 'Lift kit',
  tires: 'Bigger tires',
  snorkel: 'Snorkel',
  engine: 'Engine',
  winch: 'Winch',
};

export const UPGRADE_BLURB: Record<UpgradeKey, string> = {
  lift: 'More suspension travel, so the belly clears rocks.',
  tires: 'More grip and a slightly lower top speed.',
  snorkel: 'The engine keeps running in deeper water.',
  engine: 'More force in every gear.',
  winch: 'Longer cable and a harder pull.',
};

export function zeroUpgrades(): UpgradeLevels {
  return { lift: 0, tires: 0, snorkel: 0, engine: 0, winch: 0 };
}

export interface TunedVehicle {
  mass: number;
  engineForce: number;
  brakeForce: number;
  maxSpeed: number;
  wheelRadius: number;
  bodyWidth: number;
  bodyHeight: number;
  bodyLength: number;
  wheelbase: number;
  track: number;
  suspensionRest: number;
  suspensionTravel: number;
  suspensionStiffness: number;
  friction: number;
  rollInfluence: number;
  intake: number;
  hasSnorkel: boolean;
  winchRange: number;
  winchForce: number;
  dualRear: boolean;
}

/**
 * Turn a stock spec plus garage levels into the numbers the rig is built from.
 * Tire pressure is not here: the driver changes that while driving.
 */
export function applyUpgrades(spec: VehicleSpec, levels: UpgradeLevels): TunedVehicle {
  const lift = clampLevel(levels.lift, UPGRADE_MAX.lift);
  const tires = clampLevel(levels.tires, UPGRADE_MAX.tires);
  const snorkel = clampLevel(levels.snorkel, UPGRADE_MAX.snorkel);
  const engine = clampLevel(levels.engine, UPGRADE_MAX.engine);
  const winch = clampLevel(levels.winch, UPGRADE_MAX.winch);

  return {
    mass: spec.mass,
    engineForce: spec.engineForce * (1 + 0.18 * engine),
    brakeForce: spec.brakeForce,
    maxSpeed: spec.maxSpeed * (1 - 0.035 * tires) * (1 - 0.02 * lift),
    wheelRadius: spec.wheelRadius * (1 + 0.12 * tires),
    bodyWidth: spec.bodyWidth,
    bodyHeight: spec.bodyHeight,
    bodyLength: spec.bodyLength,
    wheelbase: spec.wheelbase,
    track: spec.track,
    suspensionRest: spec.suspensionRest + 0.08 * lift,
    suspensionTravel: spec.suspensionTravel + 0.045 * lift,
    suspensionStiffness: spec.suspensionStiffness,
    friction: spec.friction * (1 + 0.12 * tires),
    rollInfluence: spec.rollInfluence,
    intake: spec.intake,
    hasSnorkel: snorkel >= 1,
    winchRange: 16 + winch * 11,
    winchForce: 7000 + winch * 4500,
    dualRear: spec.dualRear,
  };
}

export function upgradeCost(key: UpgradeKey, currentLevel: number): number | null {
  if (currentLevel >= UPGRADE_MAX[key]) return null;
  return UPGRADE_COST[key][currentLevel] ?? null;
}

function clampLevel(level: number, max: number): number {
  if (!Number.isFinite(level)) return 0;
  return Math.max(0, Math.min(max, Math.floor(level)));
}
