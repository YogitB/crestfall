import { clamp, lerp, smoothstep } from '../math';

export interface Daylight {
  /** 0 at night, 1 at noon. */
  day: number;
  dir: { x: number; y: number; z: number };
  skyTop: [number, number, number];
  skyHorizon: [number, number, number];
  fog: [number, number, number];
  sun: [number, number, number];
  ambient: number;
  sunIntensity: number;
  hemi: number;
  headlight: number;
  exposure: number;
  fogNear: number;
  fogFar: number;
}

const NIGHT_TOP: [number, number, number] = [0.02, 0.03, 0.07];
const DAY_TOP: [number, number, number] = [0.15, 0.38, 0.78];
const NIGHT_HORIZON: [number, number, number] = [0.05, 0.06, 0.1];
const DAY_HORIZON: [number, number, number] = [0.55, 0.72, 0.78];
const SUNSET_HORIZON: [number, number, number] = [0.86, 0.42, 0.22];

/** `time` is 0..1 around the clock. 0.5 is noon. */
export function daylight(time: number): Daylight {
  const t = ((time % 1) + 1) % 1;
  const ang = (t - 0.25) * Math.PI * 2;
  const elev = Math.sin(ang);
  const across = Math.cos(ang);
  const day = clamp(elev * 1.4, 0, 1);
  const sunset = clamp(1 - Math.abs(elev) * 3.2, 0, 1) * (1 - day * 0.3);
  const y = Math.max(0.18, elev);
  const length = Math.hypot(across, y, 0.35) || 1;
  return {
    day,
    dir: { x: across / length, y: y / length, z: 0.35 / length },
    skyTop: mix3(NIGHT_TOP, DAY_TOP, day),
    skyHorizon: mix3(mix3(NIGHT_HORIZON, DAY_HORIZON, day), SUNSET_HORIZON, sunset * (1 - day)),
    fog: mix3([0.04, 0.06, 0.1], [0.42, 0.58, 0.62], day),
    sun: mix3([0.55, 0.62, 0.8], [1, 0.94, 0.82], day),
    ambient: lerp(0.04, 0.13, day),
    sunIntensity: lerp(0.08, 2.15, day),
    hemi: lerp(0.06, 0.28, day),
    headlight: 1 - smoothstep(0.12, 0.5, day),
    exposure: lerp(0.7, 0.92, day),
    fogNear: lerp(80, 170, day),
    fogFar: lerp(220, 460, day),
  };
}

function mix3(a: [number, number, number], b: [number, number, number], t: number): [number, number, number] {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}
