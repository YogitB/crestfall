import { LANDMARKS, TRAILS } from '../terrain/map';
import { PAINTS, VEHICLES, vehicleById } from '../vehicle/specs';
import { UPGRADE_MAX, zeroUpgrades, type UpgradeKey, type UpgradeLevels } from '../vehicle/upgrades';

export const SAVE_VERSION = 1;
export const SAVE_KEY = 'crestfall-save-v1';

export interface SaveData {
  version: number;
  coins: number;
  owned: string[];
  vehicleId: string;
  upgrades: Record<string, UpgradeLevels>;
  paint: Record<string, string>;
  ownedPaints: string[];
  found: string[];
  trails: string[];
  psi: number;
  lowRange: boolean;
  frontLock: boolean;
  rearLock: boolean;
  /** Dragging the mouse up pitches the view down when this is on. */
  invertCameraY: boolean;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function defaultSave(): SaveData {
  const starter = VEHICLES[0];
  return {
    version: SAVE_VERSION,
    coins: 0,
    owned: [starter.id],
    vehicleId: starter.id,
    upgrades: { [starter.id]: zeroUpgrades() },
    paint: { [starter.id]: starter.paint },
    ownedPaints: PAINTS.filter((paint) => paint.price === 0).map((paint) => paint.id),
    found: [],
    trails: [],
    psi: 22,
    lowRange: false,
    frontLock: false,
    rearLock: false,
    invertCameraY: false,
  };
}

export function serializeSave(save: SaveData): string {
  return JSON.stringify(save);
}

/** Accepts anything from localStorage. Broken data becomes a fresh game. */
export function parseSave(raw: string | null): SaveData {
  if (!raw) return defaultSave();
  try {
    return sanitizeSave(JSON.parse(raw));
  } catch {
    return defaultSave();
  }
}

export function loadSave(storage: StorageLike): SaveData {
  return parseSave(storage.getItem(SAVE_KEY));
}

export function writeSave(storage: StorageLike, save: SaveData): void {
  storage.setItem(SAVE_KEY, serializeSave(save));
}

export function sanitizeSave(value: unknown): SaveData {
  if (!value || typeof value !== 'object') return defaultSave();
  const raw = value as Partial<SaveData>;
  if (raw.version !== SAVE_VERSION) return defaultSave();

  const fallback = defaultSave();
  const knownVehicles = new Set(VEHICLES.map((vehicle) => vehicle.id));
  const knownLandmarks = new Set(LANDMARKS.map((mark) => mark.id));
  const knownTrails = new Set(TRAILS.map((trail) => trail.id));
  const knownPaints = new Set(PAINTS.map((paint) => paint.id));

  const owned = uniqueStrings(raw.owned).filter((id) => knownVehicles.has(id));
  if (!owned.includes(fallback.owned[0])) owned.unshift(fallback.owned[0]);

  const vehicleId = typeof raw.vehicleId === 'string' && owned.includes(raw.vehicleId)
    ? raw.vehicleId
    : owned[0];

  const upgrades: Record<string, UpgradeLevels> = {};
  for (const id of owned) {
    const source = raw.upgrades && typeof raw.upgrades === 'object' ? raw.upgrades[id] : undefined;
    upgrades[id] = sanitizeUpgrades(source);
  }

  const ownedPaints = uniqueStrings(raw.ownedPaints).filter((id) => knownPaints.has(id));
  for (const paint of fallback.ownedPaints) {
    if (!ownedPaints.includes(paint)) ownedPaints.push(paint);
  }

  const paint: Record<string, string> = {};
  for (const id of owned) {
    const spec = vehicleById(id);
    const chosen = raw.paint && typeof raw.paint === 'object' ? raw.paint[id] : undefined;
    paint[id] = typeof chosen === 'string' && ownedPaints.includes(chosen)
      ? chosen
      : (spec?.paint ?? 'olive');
  }

  const psi = typeof raw.psi === 'number' && Number.isFinite(raw.psi) ? Math.max(10, Math.min(36, raw.psi)) : 22;

  return {
    version: SAVE_VERSION,
    coins: typeof raw.coins === 'number' && Number.isFinite(raw.coins) ? Math.max(0, Math.floor(raw.coins)) : 0,
    owned,
    vehicleId,
    upgrades,
    paint,
    ownedPaints,
    found: uniqueStrings(raw.found).filter((id) => knownLandmarks.has(id)),
    trails: uniqueStrings(raw.trails).filter((id) => knownTrails.has(id)),
    psi,
    lowRange: raw.lowRange === true,
    frontLock: raw.frontLock === true,
    rearLock: raw.rearLock === true,
    invertCameraY: raw.invertCameraY === true,
  };
}

function sanitizeUpgrades(value: unknown): UpgradeLevels {
  const blank = zeroUpgrades();
  if (!value || typeof value !== 'object') return blank;
  const source = value as Partial<UpgradeLevels>;
  const keys: UpgradeKey[] = ['lift', 'tires', 'snorkel', 'engine', 'winch'];
  for (const key of keys) {
    const level = source[key];
    blank[key] = typeof level === 'number' && Number.isFinite(level)
      ? Math.max(0, Math.min(UPGRADE_MAX[key], Math.floor(level)))
      : 0;
  }
  return blank;
}

function uniqueStrings(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const entry of value) {
    if (typeof entry === 'string' && !out.includes(entry)) out.push(entry);
  }
  return out;
}
