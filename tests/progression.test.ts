import { describe, expect, it } from 'vitest';
import { defaultSave, loadSave, parseSave, serializeSave, writeSave, type StorageLike } from '../src/garage/save';
import { collectLandmark, finishTrail, purchasePaint, purchaseUpgrade, purchaseVehicle, selectPaint } from '../src/garage/progression';

function memoryStorage(): StorageLike {
  const box = new Map<string, string>();
  return {
    getItem: (key) => box.get(key) ?? null,
    setItem: (key, value) => {
      box.set(key, value);
    },
  };
}

describe('progression', () => {
  it('pays for a landmark once', () => {
    const first = collectLandmark(defaultSave(), 'welcome');
    expect(first.coinsGained).toBeGreaterThan(0);
    expect(first.save.found).toEqual(['welcome']);
    const again = collectLandmark(first.save, 'welcome');
    expect(again.coinsGained).toBe(0);
    expect(again.save.coins).toBe(first.save.coins);
    expect(collectLandmark(defaultSave(), 'nope').coinsGained).toBe(0);
  });

  it('pays for a trail once', () => {
    const first = finishTrail(defaultSave(), 'camp-loop');
    expect(first.coinsGained).toBe(70);
    expect(first.already).toBe(false);
    const again = finishTrail(first.save, 'camp-loop');
    expect(again.already).toBe(true);
    expect(again.coinsGained).toBe(0);
  });

  it('buys an upgrade only with enough coins and only up to the cap', () => {
    let save = defaultSave();
    expect(purchaseUpgrade(save, 'trail-wren', 'tires').reason).toBe('broke');
    save = { ...save, coins: 80 };
    const bought = purchaseUpgrade(save, 'trail-wren', 'tires');
    expect(bought.ok).toBe(true);
    expect(bought.save.coins).toBe(0);
    expect(bought.save.upgrades['trail-wren'].tires).toBe(1);
    const broke = purchaseUpgrade(bought.save, 'trail-wren', 'tires');
    expect(broke.reason).toBe('broke');
    let rich = { ...defaultSave(), coins: 1000 };
    rich = purchaseUpgrade(rich, 'trail-wren', 'snorkel').save;
    expect(purchaseUpgrade(rich, 'trail-wren', 'snorkel').reason).toBe('max');
    expect(purchaseUpgrade(defaultSave(), 'ironmule', 'lift').reason).toBe('missing');
  });

  it('sells a vehicle, then refuses a second copy', () => {
    const broke = purchaseVehicle(defaultSave(), 'sable');
    expect(broke.reason).toBe('broke');
    const save = { ...defaultSave(), coins: 260 };
    const bought = purchaseVehicle(save, 'sable');
    expect(bought.ok).toBe(true);
    expect(bought.save.owned).toContain('sable');
    expect(bought.save.vehicleId).toBe('sable');
    expect(bought.save.upgrades.sable.engine).toBe(0);
    expect(purchaseVehicle(bought.save, 'sable').reason).toBe('owned');
  });

  it('sells paint and will not apply a color you do not own', () => {
    const bought = purchasePaint({ ...defaultSave(), coins: 25 }, 'signal');
    expect(bought.ok).toBe(true);
    const painted = selectPaint(bought.save, 'trail-wren', 'signal');
    expect(painted.ok).toBe(true);
    expect(painted.save.paint['trail-wren']).toBe('signal');
    expect(selectPaint(defaultSave(), 'trail-wren', 'signal').ok).toBe(false);
  });
});

describe('save data', () => {
  it('round-trips through storage', () => {
    const storage = memoryStorage();
    const marked = collectLandmark(defaultSave(), 'pine').save;
    writeSave(storage, marked);
    const loaded = loadSave(storage);
    expect(loaded.found).toEqual(['pine']);
    expect(loaded.coins).toBe(marked.coins);
    expect(serializeSave(loaded)).toBe(serializeSave(marked));
  });

  it('recovers from missing, broken, and outdated payloads', () => {
    expect(parseSave(null).vehicleId).toBe('trail-wren');
    expect(parseSave('{').vehicleId).toBe('trail-wren');
    expect(parseSave(JSON.stringify({ version: 0, coins: 40 })).coins).toBe(0);
  });

  it('clamps bad fields and drops ids the game does not know', () => {
    const save = parseSave(JSON.stringify({
      version: 1,
      coins: -20,
      owned: ['no-such-truck', 'sable', 'sable'],
      vehicleId: 'ghost',
      upgrades: { sable: { lift: 9, tires: 1, snorkel: 0, engine: -3, winch: 1 } },
      paint: { sable: 'frost' },
      ownedPaints: ['olive', 'signal'],
      found: ['welcome', 'welcome', 'not-a-place'],
      trails: ['camp-loop', 'made-up'],
      psi: 400,
      lowRange: true,
    }));
    expect(save.coins).toBe(0);
    expect(save.owned).toEqual(['trail-wren', 'sable']);
    expect(save.vehicleId).toBe('trail-wren');
    expect(save.upgrades.sable.lift).toBe(2);
    expect(save.upgrades.sable.engine).toBe(0);
    expect(save.paint.sable).toBe('sand');
    expect(save.found).toEqual(['welcome']);
    expect(save.trails).toEqual(['camp-loop']);
    expect(save.psi).toBe(36);
    expect(save.lowRange).toBe(true);
  });
});
