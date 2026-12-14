import { mulberry32 } from '../math';
import { BOULDER_CLUSTERS } from './map';
import { CAMP, MAP_HALF, SNOW_LINE, mudFactor, roadFactor, slopeAt, terrainHeight, waterDepth } from './world';

export interface TreeSpawn {
  x: number;
  y: number;
  z: number;
  scale: number;
  yaw: number;
  kind: 'pine' | 'leaf';
  snowy: boolean;
}

export interface RockSpawn {
  x: number;
  y: number;
  z: number;
  scale: number;
  yaw: number;
  tilt: number;
}

export interface BoulderSpawn {
  x: number;
  y: number;
  z: number;
  radius: number;
  yaw: number;
  box: boolean;
}

const TREE_STEP = 4.2;

export function scatterTrees(): TreeSpawn[] {
  const rng = mulberry32(2026);
  const trees: TreeSpawn[] = [];
  const limit = MAP_HALF - 10;
  for (let x = -limit; x <= limit; x += TREE_STEP) {
    for (let z = -limit; z <= limit; z += TREE_STEP) {
      const px = x + (rng() - 0.5) * TREE_STEP * 0.8;
      const pz = z + (rng() - 0.5) * TREE_STEP * 0.8;
      const h = terrainHeight(px, pz);
      if (waterDepth(px, pz, h) > 0.12) continue;
      if (mudFactor(px, pz) > 0.55) continue;
      if (Math.hypot(px - CAMP.x, pz - CAMP.z) < 16) continue;
      if (roadFactor(px, pz) > 0.12) continue;
      const slope = slopeAt(px, pz);
      if (slope > 0.62) continue;
      if (h > SNOW_LINE + 4) continue;
      const forest = h < 36 && slope < 0.34;
      const chance = forest ? 0.92 : h > SNOW_LINE - 6 ? 0.28 : 0.46;
      if (rng() > chance) continue;
      const pine = h > 22 || rng() > 0.45;
      trees.push({
        x: px,
        y: h,
        z: pz,
        scale: 0.95 + rng() * 1.05,
        yaw: rng() * Math.PI * 2,
        kind: pine ? 'pine' : 'leaf',
        snowy: h > SNOW_LINE - 8,
      });
    }
  }
  return trees;
}

/** Decorative rocks. The ones the truck can actually climb are `scatterBoulders`. */
export function scatterRocks(): RockSpawn[] {
  const rng = mulberry32(11);
  const rocks: RockSpawn[] = [];
  const step = 9;
  const limit = MAP_HALF - 12;
  for (let x = -limit; x <= limit; x += step) {
    for (let z = -limit; z <= limit; z += step) {
      const px = x + (rng() - 0.5) * step;
      const pz = z + (rng() - 0.5) * step;
      const h = terrainHeight(px, pz);
      if (waterDepth(px, pz, h) > 0.05) continue;
      if (Math.hypot(px - CAMP.x, pz - CAMP.z) < 18) continue;
      const slope = slopeAt(px, pz);
      const alpine = h > 34 || slope > 0.4;
      if (!alpine || rng() > 0.55) continue;
      rocks.push({
        x: px,
        y: h,
        z: pz,
        scale: 0.35 + rng() * (slope > 0.5 ? 1.3 : 0.7),
        yaw: rng() * Math.PI * 2,
        tilt: (rng() - 0.5) * 0.6,
      });
    }
  }
  return rocks;
}

export function scatterBoulders(): BoulderSpawn[] {
  const rng = mulberry32(77);
  const out: BoulderSpawn[] = [];
  for (const cluster of BOULDER_CLUSTERS) {
    for (let i = 0; i < cluster.count; i++) {
      const ang = rng() * Math.PI * 2;
      const dist = Math.sqrt(rng()) * cluster.radius;
      const x = cluster.x + Math.cos(ang) * dist;
      const z = cluster.z + Math.sin(ang) * dist;
      const h = terrainHeight(x, z);
      if (waterDepth(x, z, h) > 0.25) continue;
      if (Math.hypot(x - CAMP.x, z - CAMP.z) < 18) continue;
      const radius = cluster.minSize + rng() * (cluster.maxSize - cluster.minSize);
      out.push({
        x,
        y: h - radius * 0.15,
        z,
        radius,
        yaw: rng() * Math.PI * 2,
        box: rng() > 0.72,
      });
    }
  }
  return out;
}
