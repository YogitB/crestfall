import { CAMP, LAKE } from './world';

export interface Landmark {
  id: string;
  name: string;
  x: number;
  z: number;
  coins: number;
}

export type Difficulty = 'easy' | 'medium' | 'hard' | 'extreme';

export interface Trail {
  id: string;
  name: string;
  difficulty: Difficulty;
  blurb: string;
  coins: number;
  start: { x: number; z: number };
  finish: { x: number; z: number };
}

export const LANDMARKS: Landmark[] = [
  { id: 'welcome', name: 'Welcome Cairn', x: 70, z: 146, coins: 45 },
  { id: 'boathouse', name: 'Boathouse Lantern', x: 52, z: 160, coins: 40 },
  { id: 'heron', name: 'Heron Island', x: LAKE.x, z: LAKE.z, coins: 80 },
  { id: 'pine', name: 'Pine Cache', x: 108, z: 96, coins: 40 },
  { id: 'boot', name: 'Muddy Boot', x: 104, z: 112, coins: 50 },
  { id: 'fence', name: 'East Fence', x: 140, z: 136, coins: 40 },
  { id: 'ford-stone', name: 'Ford Stone', x: 18, z: 30, coins: 55 },
  { id: 'switch', name: 'Switchback Nail', x: 64, z: 28, coins: 60 },
  { id: 'quarry', name: 'Quarry Shelf', x: 118, z: 24, coins: 65 },
  { id: 'talus', name: 'Talus Cache', x: 96, z: -2, coins: 70 },
  { id: 'eagle', name: 'Eagle Shelf', x: -48, z: 36, coins: 55 },
  { id: 'stake', name: 'Snow Stake', x: 18, z: -18, coins: 75 },
  { id: 'axe', name: 'Ice Axe', x: 28, z: -40, coins: 85 },
  { id: 'summit', name: 'Summit Can', x: -4, z: -58, coins: 100 },
  { id: 'saddle', name: 'West Saddle', x: -70, z: -30, coins: 60 },
  { id: 'cedar', name: 'Cedar Gift', x: -96, z: 48, coins: 50 },
  { id: 'bell', name: 'Ridgeline Bell', x: 55, z: -8, coins: 70 },
  { id: 'flag', name: 'Glacier Flag', x: 4, z: -78, coins: 90 },
];

export const TRAILS: Trail[] = [
  {
    id: 'camp-loop',
    name: 'Camp Loop',
    difficulty: 'easy',
    blurb: 'A flat run through the lakeside trees.',
    coins: 70,
    start: { x: 74, z: 140 },
    finish: { x: 132, z: 128 },
  },
  {
    id: 'black-mud',
    name: 'Black Mud',
    difficulty: 'medium',
    blurb: 'Two bogs between the camp and the hill.',
    coins: 100,
    start: { x: 108, z: 124 },
    finish: { x: 88, z: 90 },
  },
  {
    id: 'low-ford',
    name: 'Low Ford',
    difficulty: 'hard',
    blurb: 'A shallow crossing. The pool downstream is not shallow.',
    coins: 130,
    start: { x: 18, z: 30 },
    finish: { x: 42, z: 18 },
  },
  {
    id: 'scree-garden',
    name: 'Scree Garden',
    difficulty: 'hard',
    blurb: 'Boulders on the shoulder. Low range earns its name.',
    coins: 160,
    start: { x: 48, z: 36 },
    finish: { x: 88, z: 8 },
  },
  {
    id: 'glass-peak',
    name: 'Glass Peak',
    difficulty: 'extreme',
    blurb: 'Snow, then the glacier. There is no hurry.',
    coins: 240,
    start: { x: 20, z: -16 },
    finish: { x: -2, z: -62 },
  },
];

export interface BoulderCluster {
  x: number;
  z: number;
  count: number;
  radius: number;
  minSize: number;
  maxSize: number;
}

/** Hand-placed piles. Exact rocks are jittered from a fixed seed in scatter.ts. */
export const BOULDER_CLUSTERS: BoulderCluster[] = [
  { x: 102, z: 124, count: 6, radius: 6, minSize: 0.35, maxSize: 0.85 },
  { x: 72, z: 18, count: 10, radius: 14, minSize: 0.45, maxSize: 1.15 },
  { x: 96, z: -4, count: 12, radius: 16, minSize: 0.55, maxSize: 1.45 },
  { x: 48, z: 22, count: 7, radius: 10, minSize: 0.4, maxSize: 1.05 },
  { x: 8, z: -46, count: 6, radius: 12, minSize: 0.4, maxSize: 1.1 },
  { x: -20, z: 8, count: 5, radius: 12, minSize: 0.45, maxSize: 1.2 },
];

export const CAMP_POINT = CAMP;
