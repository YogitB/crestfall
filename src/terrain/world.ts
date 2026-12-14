import { clamp, lerp, smoothstep } from '../math';
import { fbm } from './noise';

/**
 * The mountain is a function, not a mesh someone modeled.
 * `baseHeight` is the hills, the lake, and the camp pad.
 * `terrainHeight` then cuts the river into that shape.
 * The physics heightfield and the drawn mesh both sample this, so the
 * truck drives on the same ground you see.
 */

export const MAP_SIZE = 400;
export const MAP_SEGMENTS = 160;
export const MAP_HALF = MAP_SIZE / 2;

export const LAKE = { x: -8, z: 122, radius: 54, level: 10.2 };
export const SNOW_LINE = 60;
/** Nose points down the camp road, toward the first gate. */
export const CAMP = { x: 82, z: 150, yaw: Math.atan2(8, 32) };

export const GARAGE = { x: CAMP.x + 16, z: CAMP.z + 4 };

export type Surface = 'grass' | 'dirt' | 'mud' | 'rock' | 'snow' | 'sand' | 'water';

interface RiverKnot {
  x: number;
  z: number;
  depth: number;
  width: number;
}

/**
 * Hard-coded after a downhill walk from the south face of the peak into
 * the lake. The middle knot is the ford: wide, and only shin-deep.
 * The knot after it is the pool that drowns a stock intake.
 */
export const RIVER: RiverKnot[] = [
  { x: 16, z: 2, depth: 0.48, width: 5 },
  // Wide and shallow: the Low Ford trail crosses here.
  { x: 30, z: 24, depth: 0.32, width: 10 },
  { x: 42, z: 44, depth: 0.62, width: 6.2 },
  // Pool below the ford. Deep enough to stall a stock intake, not a snorkel.
  { x: 35, z: 54, depth: 1.28, width: 8 },
  { x: 22, z: 72, depth: 0.4, width: 5.5 },
  { x: 6, z: 102, depth: 0.4, width: 7 },
];

export const MUD: { x: number; z: number; rx: number; rz: number; rot: number }[] = [
  { x: 100, z: 112, rx: 14, rz: 10, rot: 0.25 },
  { x: 92, z: 96, rx: 12, rz: 9, rot: -0.2 },
  { x: 136, z: 108, rx: 11, rz: 8, rot: 0.55 },
  { x: 148, z: 88, rx: 10, rz: 8, rot: 0.1 },
];

export const ROAD: { x: number; z: number }[] = [
  { x: 82, z: 150 },
  { x: 74, z: 118 },
  { x: 58, z: 86 },
  { x: 52, z: 52 },
  { x: 70, z: 18 },
  { x: 78, z: -8 },
];

/** Shelf height at the first three knots. Later knots keep the raw mountain. */
const ROAD_SHELF = [15.2, 17.4, 20.2];

/**
 * Straight on from camp, past the first bend, so holding W does not
 * launch the truck into the cut bank.
 */
const STRAIGHT_SHELF = {
  a: { x: 74, z: 118 },
  b: { x: 64, z: 78 },
  ha: 17.4,
  hb: 19.2,
};

function gauss(x: number, z: number, cx: number, cz: number, amp: number, sigma: number): number {
  const dx = x - cx;
  const dz = z - cz;
  return amp * Math.exp(-(dx * dx + dz * dz) / (2 * sigma * sigma));
}

function flatten(
  height: number,
  x: number,
  z: number,
  cx: number,
  cz: number,
  radius: number,
  target: number,
  blend: number,
): number {
  const d = Math.hypot(x - cx, z - cz);
  if (d >= radius + blend) return height;
  if (d <= radius) return target;
  const t = smoothstep(radius, radius + blend, d);
  return lerp(target, height, t);
}

/** Hills, lake basin, and the camp pad. No river yet. */
export function baseHeight(x: number, z: number): number {
  let h = 15.5;
  h += gauss(x, z, 8, -52, 68, 74);
  h += gauss(x, z, 102, -6, 30, 38);
  h += gauss(x, z, -118, 12, 18, 56);
  h += gauss(x, z, -36, -90, 14, 42);
  h += 6.2 * fbm(x, z, 0.011, 4);
  h += 1.7 * fbm(x + 80, z - 30, 0.042, 2);

  const dx = x - LAKE.x;
  const dz = z - LAKE.z;
  const d = Math.hypot(dx, dz);
  if (d < LAKE.radius + 18) {
    const bowl = clamp((LAKE.radius - d) / LAKE.radius, 0, 1);
    const island = Math.exp(-(d * d) / (2 * 7.2 * 7.2)) * 9.6;
    const bed = LAKE.level - 7.4 * bowl * bowl + island;
    const pull = smoothstep(LAKE.radius + 18, LAKE.radius - 6, d);
    h = lerp(h, Math.min(h, bed), pull);
  }
  if (d >= LAKE.radius && d < LAKE.radius + 22 && h < LAKE.level + 0.45) {
    const t = (d - LAKE.radius) / 22;
    h = lerp(LAKE.level + 0.45, h, t);
  }

  h = flatten(h, x, z, CAMP.x, CAMP.z, 16, 15.2, 12);
  h = blendRoadShelf(h, x, z);

  const edge = Math.min(MAP_HALF - Math.abs(x), MAP_HALF - Math.abs(z));
  if (edge < 16) h += (1 - edge / 16) * 26;

  return h;
}

/** Shave the first stretch of trail into a grade the stock truck can drive. */
function blendRoadShelf(height: number, x: number, z: number): number {
  let bestDist = Infinity;
  let target = height;
  for (let i = 0; i < ROAD_SHELF.length - 1; i++) {
    const a = ROAD[i];
    const b = ROAD[i + 1];
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const len2 = abx * abx + abz * abz;
    const t = len2 === 0 ? 0 : clamp(((x - a.x) * abx + (z - a.z) * abz) / len2, 0, 1);
    const dist = Math.hypot(x - (a.x + abx * t), z - (a.z + abz * t));
    if (dist < bestDist) {
      bestDist = dist;
      target = lerp(ROAD_SHELF[i], ROAD_SHELF[i + 1], t);
    }
  }
  const straight = shelfSegment(x, z, STRAIGHT_SHELF.a, STRAIGHT_SHELF.b, STRAIGHT_SHELF.ha, STRAIGHT_SHELF.hb);
  if (straight && straight.dist < bestDist) {
    bestDist = straight.dist;
    target = straight.height;
  }
  if (bestDist > 11) return height;
  const pull = 1 - smoothstep(4.2, 11, bestDist);
  return lerp(height, target, pull);
}

function shelfSegment(
  x: number,
  z: number,
  a: { x: number; z: number },
  b: { x: number; z: number },
  ha: number,
  hb: number,
): { dist: number; height: number } | null {
  const abx = b.x - a.x;
  const abz = b.z - a.z;
  const len2 = abx * abx + abz * abz;
  if (len2 === 0) return null;
  const t = clamp(((x - a.x) * abx + (z - a.z) * abz) / len2, 0, 1);
  return {
    dist: Math.hypot(x - (a.x + abx * t), z - (a.z + abz * t)),
    height: lerp(ha, hb, t),
  };
}

function closestKnot(x: number, z: number): {
  dist: number;
  x: number;
  z: number;
  depth: number;
  width: number;
  along: number;
} | null {
  let bestDist = Infinity;
  let bestX = 0;
  let bestZ = 0;
  let bestDepth = 0;
  let bestWidth = 0;
  let bestAlong = 0;
  let walked = 0;
  for (let i = 0; i < RIVER.length - 1; i++) {
    const a = RIVER[i];
    const b = RIVER[i + 1];
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const len2 = abx * abx + abz * abz;
    const t = len2 === 0 ? 0 : clamp(((x - a.x) * abx + (z - a.z) * abz) / len2, 0, 1);
    const px = a.x + abx * t;
    const pz = a.z + abz * t;
    const dist = Math.hypot(x - px, z - pz);
    if (dist < bestDist) {
      bestDist = dist;
      bestX = px;
      bestZ = pz;
      bestDepth = lerp(a.depth, b.depth, t);
      bestWidth = lerp(a.width, b.width, t);
      bestAlong = walked + Math.sqrt(len2) * t;
    }
    walked += Math.sqrt(len2);
  }
  if (!Number.isFinite(bestDist)) return null;
  return { dist: bestDist, x: bestX, z: bestZ, depth: bestDepth, width: bestWidth, along: bestAlong };
}

interface RiverCut {
  bed: number;
  surface: number;
  width: number;
  dist: number;
}

function riverCut(x: number, z: number): RiverCut | null {
  const hit = closestKnot(x, z);
  if (!hit || hit.dist > hit.width) return null;
  const bank = baseHeight(hit.x, hit.z);
  const edge = hit.dist / hit.width;
  const depth = hit.depth * (1 - edge * edge);
  const bed = bank - depth;
  // The water sits just under the untouched bank, so the channel looks cut in.
  const surface = bank - 0.06;
  return { bed, surface, width: hit.width, dist: hit.dist };
}

export function terrainHeight(x: number, z: number): number {
  const base = baseHeight(x, z);
  const cut = riverCut(x, z);
  if (!cut) return base;
  return Math.min(base, cut.bed);
}

/** Water surface Y, or null where the ground is dry. */
export function waterSurface(x: number, z: number): number | null {
  const lakeDist = Math.hypot(x - LAKE.x, z - LAKE.z);
  const inLake = lakeDist < LAKE.radius;
  const cut = riverCut(x, z);
  if (inLake && cut) return Math.max(LAKE.level, cut.surface);
  if (inLake) return LAKE.level;
  if (cut && cut.surface > cut.bed + 0.08) return cut.surface;
  return null;
}

export function waterDepth(x: number, z: number, groundY: number): number {
  const surface = waterSurface(x, z);
  if (surface == null) return 0;
  return Math.max(0, surface - groundY);
}

/** 0 outside a mud patch, 1 at the middle. */
export function mudFactor(x: number, z: number): number {
  let best = 0;
  for (const patch of MUD) {
    const dx = x - patch.x;
    const dz = z - patch.z;
    const c = Math.cos(patch.rot);
    const s = Math.sin(patch.rot);
    const lx = (dx * c + dz * s) / patch.rx;
    const lz = (-dx * s + dz * c) / patch.rz;
    const e = lx * lx + lz * lz;
    if (e < 1) best = Math.max(best, 1 - e);
  }
  return best;
}

export function roadFactor(x: number, z: number): number {
  let best = 0;
  const width = 4.2;
  for (let i = 0; i < ROAD.length - 1; i++) {
    const a = ROAD[i];
    const b = ROAD[i + 1];
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const len2 = abx * abx + abz * abz;
    const t = len2 === 0 ? 0 : clamp(((x - a.x) * abx + (z - a.z) * abz) / len2, 0, 1);
    const dist = Math.hypot(x - (a.x + abx * t), z - (a.z + abz * t));
    if (dist < width) best = Math.max(best, 1 - dist / width);
  }
  return best;
}

export function slopeAt(x: number, z: number): number {
  const e = 1.6;
  const hx = terrainHeight(x + e, z) - terrainHeight(x - e, z);
  const hz = terrainHeight(x, z + e) - terrainHeight(x, z - e);
  return Math.hypot(hx, hz) / (2 * e);
}

export function surfaceAt(x: number, z: number): Surface {
  const h = terrainHeight(x, z);
  const depth = waterDepth(x, z, h);
  if (depth > 0.12) return 'water';
  if (mudFactor(x, z) > 0.42) return 'mud';
  if (roadFactor(x, z) > 0.55) return 'dirt';
  const slope = slopeAt(x, z);
  if (h > SNOW_LINE && slope < 0.85) return 'snow';
  if (slope > 0.58 || h > 40) return 'rock';
  const shore = waterSurface(x, z + 3) ?? waterSurface(x + 3, z) ?? waterSurface(x - 3, z);
  if (shore != null && h < shore + 1.4) return 'sand';
  if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.radius + 7 && h < LAKE.level + 1.6) return 'sand';
  return 'grass';
}

export interface RibbonPoint {
  x: number;
  y: number;
  z: number;
}

/** A triangle strip's left and right bank, used to draw the river. */
export function riverRibbon(step = 5): { left: RibbonPoint[]; right: RibbonPoint[] } {
  const left: RibbonPoint[] = [];
  const right: RibbonPoint[] = [];
  for (let i = 0; i < RIVER.length - 1; i++) {
    const a = RIVER[i];
    const b = RIVER[i + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const n = Math.max(1, Math.round(len / step));
    for (let s = i === 0 ? 0 : 1; s <= n; s++) {
      const t = s / n;
      const x = lerp(a.x, b.x, t);
      const z = lerp(a.z, b.z, t);
      const width = lerp(a.width, b.width, t) * 0.82;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const inv = Math.hypot(dx, dz) || 1;
      const px = -dz / inv;
      const pz = dx / inv;
      const cutL = riverCut(x + px * width, z + pz * width);
      const cutR = riverCut(x - px * width, z - pz * width);
      const mid = riverCut(x, z);
      const y = (mid?.surface ?? baseHeight(x, z)) + 0.08;
      left.push({ x: x + px * width, y: cutL ? Math.min(y, cutL.surface + 0.08) : y, z: z + pz * width });
      right.push({ x: x - px * width, y: cutR ? Math.min(y, cutR.surface + 0.08) : y, z: z - pz * width });
    }
  }
  return { left, right };
}

/** Samples along the river center used by tests and the ford trail. */
export function riverCenterSamples(step = 4): { x: number; z: number; depth: number; height: number }[] {
  const out: { x: number; z: number; depth: number; height: number }[] = [];
  for (let i = 0; i < RIVER.length - 1; i++) {
    const a = RIVER[i];
    const b = RIVER[i + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const n = Math.max(1, Math.round(len / step));
    for (let s = 0; s <= n; s++) {
      const t = s / n;
      const x = lerp(a.x, b.x, t);
      const z = lerp(a.z, b.z, t);
      const height = terrainHeight(x, z);
      out.push({ x, z, height, depth: waterDepth(x, z, height) });
    }
  }
  return out;
}

export interface BiomeColor {
  r: number;
  g: number;
  b: number;
}

function mix(a: BiomeColor, b: BiomeColor, t: number): BiomeColor {
  return {
    r: lerp(a.r, b.r, t),
    g: lerp(a.g, b.g, t),
    b: lerp(a.b, b.b, t),
  };
}

const COLORS = {
  grass: { r: 0.18, g: 0.46, b: 0.1 },
  grassDark: { r: 0.09, g: 0.28, b: 0.06 },
  dirt: { r: 0.46, g: 0.28, b: 0.1 },
  mud: { r: 0.18, g: 0.12, b: 0.07 },
  rock: { r: 0.48, g: 0.44, b: 0.38 },
  rockDark: { r: 0.3, g: 0.27, b: 0.24 },
  snow: { r: 0.86, g: 0.89, b: 0.92 },
  sand: { r: 0.72, g: 0.64, b: 0.45 },
  bed: { r: 0.32, g: 0.36, b: 0.28 },
};

/** Smooth paint for the terrain mesh. Gameplay uses the discrete `surfaceAt`. */
export function biomeColor(x: number, z: number, height: number, slope: number, shade: number): BiomeColor {
  let color = mix(COLORS.grassDark, COLORS.grass, shade);
  const rock = clamp(smoothstep(0.32, 0.72, slope) + smoothstep(34, 46, height) * 0.65, 0, 1);
  color = mix(color, mix(COLORS.rockDark, COLORS.rock, shade), rock);
  const snow = smoothstep(SNOW_LINE - 8, SNOW_LINE + 3, height) * (1 - slope * 0.35);
  color = mix(color, COLORS.snow, clamp(snow, 0, 1));
  const mud = mudFactor(x, z);
  if (mud > 0) color = mix(color, COLORS.mud, mud * 0.92);
  const road = roadFactor(x, z);
  if (road > 0) color = mix(color, COLORS.dirt, road * 0.75);
  const depth = waterDepth(x, z, height);
  if (depth > 0.05) color = mix(color, COLORS.bed, clamp(depth / 1.5, 0, 1));
  else if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.radius + 8 && height < LAKE.level + 1.8) {
    color = mix(color, COLORS.sand, 0.7);
  }
  return color;
}
