import { LANDMARKS, TRAILS, type Landmark, type Trail } from '../terrain/map';
import { PAINTS, VEHICLES, paintById, vehicleById } from '../vehicle/specs';
import { upgradeCost, zeroUpgrades, type UpgradeKey } from '../vehicle/upgrades';
import { type SaveData } from './save';

export interface CollectResult {
  save: SaveData;
  coinsGained: number;
  landmark?: Landmark;
}

export interface TrailResult {
  save: SaveData;
  coinsGained: number;
  trail?: Trail;
  already: boolean;
}

export interface PurchaseResult {
  save: SaveData;
  ok: boolean;
  reason?: 'missing' | 'owned' | 'broke' | 'max';
}

function cloneSave(save: SaveData): SaveData {
  const upgrades: SaveData['upgrades'] = {};
  for (const [id, levels] of Object.entries(save.upgrades)) {
    upgrades[id] = { ...levels };
  }
  return {
    ...save,
    owned: [...save.owned],
    upgrades,
    paint: { ...save.paint },
    ownedPaints: [...save.ownedPaints],
    found: [...save.found],
    trails: [...save.trails],
  };
}

export function collectLandmark(save: SaveData, id: string): CollectResult {
  const landmark = LANDMARKS.find((mark) => mark.id === id);
  if (!landmark || save.found.includes(id)) {
    return { save, coinsGained: 0, landmark };
  }
  const next = cloneSave(save);
  next.found.push(id);
  next.coins += landmark.coins;
  return { save: next, coinsGained: landmark.coins, landmark };
}

export function finishTrail(save: SaveData, id: string): TrailResult {
  const trail = TRAILS.find((entry) => entry.id === id);
  if (!trail) return { save, coinsGained: 0, already: false };
  if (save.trails.includes(id)) return { save, coinsGained: 0, trail, already: true };
  const next = cloneSave(save);
  next.trails.push(id);
  next.coins += trail.coins;
  return { save: next, coinsGained: trail.coins, trail, already: false };
}

export function purchaseVehicle(save: SaveData, id: string): PurchaseResult {
  const spec = vehicleById(id);
  if (!spec) return { save, ok: false, reason: 'missing' };
  if (save.owned.includes(id)) return { save, ok: false, reason: 'owned' };
  if (save.coins < spec.price) return { save, ok: false, reason: 'broke' };
  const next = cloneSave(save);
  next.coins -= spec.price;
  next.owned.push(id);
  next.upgrades[id] = zeroUpgrades();
  next.paint[id] = spec.paint;
  next.vehicleId = id;
  return { save: next, ok: true };
}

export function selectVehicle(save: SaveData, id: string): PurchaseResult {
  if (!save.owned.includes(id)) return { save, ok: false, reason: 'missing' };
  const next = cloneSave(save);
  next.vehicleId = id;
  return { save: next, ok: true };
}

export function purchaseUpgrade(save: SaveData, vehicleId: string, key: UpgradeKey): PurchaseResult {
  if (!VEHICLES.some((vehicle) => vehicle.id === vehicleId)) return { save, ok: false, reason: 'missing' };
  if (!save.owned.includes(vehicleId)) return { save, ok: false, reason: 'missing' };
  const levels = save.upgrades[vehicleId] ?? zeroUpgrades();
  const cost = upgradeCost(key, levels[key]);
  if (cost == null) return { save, ok: false, reason: 'max' };
  if (save.coins < cost) return { save, ok: false, reason: 'broke' };
  const next = cloneSave(save);
  next.coins -= cost;
  next.upgrades[vehicleId] = { ...levels, [key]: levels[key] + 1 };
  return { save: next, ok: true };
}

export function purchasePaint(save: SaveData, paintId: string): PurchaseResult {
  const paint = paintById(paintId);
  if (!paint) return { save, ok: false, reason: 'missing' };
  if (save.ownedPaints.includes(paintId)) return { save, ok: false, reason: 'owned' };
  if (save.coins < paint.price) return { save, ok: false, reason: 'broke' };
  const next = cloneSave(save);
  next.coins -= paint.price;
  next.ownedPaints.push(paintId);
  return { save: next, ok: true };
}

export function selectPaint(save: SaveData, vehicleId: string, paintId: string): PurchaseResult {
  if (!save.owned.includes(vehicleId)) return { save, ok: false, reason: 'missing' };
  if (!save.ownedPaints.includes(paintId)) return { save, ok: false, reason: 'missing' };
  if (!PAINTS.some((paint) => paint.id === paintId)) return { save, ok: false, reason: 'missing' };
  const next = cloneSave(save);
  next.paint[vehicleId] = paintId;
  return { save: next, ok: true };
}
