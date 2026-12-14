import { hash2 } from '../math';

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/** Value noise in approximately -1..1. */
export function valueNoise(x: number, z: number): number {
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const tx = fade(x - x0);
  const tz = fade(z - z0);
  const v00 = hash2(x0, z0);
  const v10 = hash2(x0 + 1, z0);
  const v01 = hash2(x0, z0 + 1);
  const v11 = hash2(x0 + 1, z0 + 1);
  const a = v00 + (v10 - v00) * tx;
  const b = v01 + (v11 - v01) * tx;
  return (a + (b - a) * tz) * 2 - 1;
}

/** Fractional Brownian motion, roughly -1..1. */
export function fbm(x: number, z: number, frequency: number, octaves: number): number {
  let amplitude = 1;
  let sum = 0;
  let norm = 0;
  let freq = frequency;
  for (let i = 0; i < octaves; i++) {
    sum += amplitude * valueNoise(x * freq, z * freq);
    norm += amplitude;
    amplitude *= 0.5;
    freq *= 2.07;
  }
  return sum / norm;
}
