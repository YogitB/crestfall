import { describe, expect, it } from 'vitest';
import { applyUpgrades, upgradeCost, zeroUpgrades } from '../src/vehicle/upgrades';
import { vehicleById } from '../src/vehicle/specs';

const wren = vehicleById('trail-wren');
if (!wren) throw new Error('missing starter vehicle');

describe('upgrade effects', () => {
  const stock = applyUpgrades(wren, zeroUpgrades());

  it('leaves a stock truck without a snorkel and with the base winch', () => {
    expect(stock.hasSnorkel).toBe(false);
    expect(stock.suspensionRest).toBe(wren.suspensionRest);
    expect(stock.wheelRadius).toBe(wren.wheelRadius);
    expect(stock.engineForce).toBe(wren.engineForce);
    expect(stock.winchRange).toBe(16);
  });

  it('raises the suspension with a lift kit', () => {
    const lifted = applyUpgrades(wren, { ...zeroUpgrades(), lift: 2 });
    expect(lifted.suspensionRest).toBeGreaterThan(stock.suspensionRest);
    expect(lifted.suspensionTravel).toBeGreaterThan(stock.suspensionTravel);
    expect(lifted.maxSpeed).toBeLessThan(stock.maxSpeed);
  });

  it('gives bigger tires more grip and less top speed', () => {
    const tires = applyUpgrades(wren, { ...zeroUpgrades(), tires: 2 });
    expect(tires.wheelRadius).toBeGreaterThan(stock.wheelRadius);
    expect(tires.friction).toBeGreaterThan(stock.friction);
    expect(tires.maxSpeed).toBeLessThan(stock.maxSpeed);
  });

  it('adds engine force, a snorkel flag, and a stronger winch', () => {
    const built = applyUpgrades(wren, { ...zeroUpgrades(), engine: 3, snorkel: 1, winch: 2 });
    expect(built.engineForce).toBeGreaterThan(stock.engineForce);
    expect(built.hasSnorkel).toBe(true);
    expect(built.intake).toBe(stock.intake);
    expect(built.winchRange).toBeGreaterThan(stock.winchRange);
    expect(built.winchForce).toBeGreaterThan(stock.winchForce);
  });

  it('prices the next level and stops at the cap', () => {
    expect(upgradeCost('snorkel', 0)).toBe(90);
    expect(upgradeCost('snorkel', 1)).toBeNull();
    expect(upgradeCost('engine', 2)).toBeGreaterThan(0);
    expect(upgradeCost('engine', 3)).toBeNull();
  });
});
