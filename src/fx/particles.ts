import * as THREE from 'three';
import type { Surface } from '../terrain/world';

interface Particle {
  life: number;
  max: number;
  vx: number;
  vy: number;
  vz: number;
}

const MAX = 280;

/** Dust, mud clods, and water spray. One buffer, recycled. */
export class Particles {
  readonly points: THREE.Points;
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly parts: Particle[] = [];
  private cursor = 0;

  constructor(scene: THREE.Scene) {
    this.positions = new Float32Array(MAX * 3);
    this.colors = new Float32Array(MAX * 3);
    for (let i = 0; i < MAX; i++) this.parts.push({ life: 0, max: 1, vx: 0, vy: 0, vz: 0 });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.35,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  spawn(x: number, y: number, z: number, surface: Surface, speed: number): void {
    if (speed < 1.5) return;
    const index = this.cursor;
    this.cursor = (this.cursor + 1) % MAX;
    const part = this.parts[index];
    part.life = 0.6;
    part.max = 0.6;
    part.vx = (Math.random() - 0.5) * 1.4;
    part.vy = 0.8 + Math.random() * 1.6;
    part.vz = (Math.random() - 0.5) * 1.4;
    const i = index * 3;
    this.positions[i] = x;
    this.positions[i + 1] = y + 0.1;
    this.positions[i + 2] = z;
    const color = surface === 'water' ? [0.7, 0.85, 0.9] : surface === 'mud' ? [0.28, 0.18, 0.1] : surface === 'snow' ? [0.9, 0.93, 0.95] : [0.55, 0.45, 0.3];
    this.colors[i] = color[0];
    this.colors[i + 1] = color[1];
    this.colors[i + 2] = color[2];
  }

  update(dt: number): void {
    for (let n = 0; n < MAX; n++) {
      const part = this.parts[n];
      const i = n * 3;
      if (part.life <= 0) {
        this.positions[i + 1] = -100;
        continue;
      }
      part.life -= dt;
      part.vy -= 6 * dt;
      this.positions[i] += part.vx * dt;
      this.positions[i + 1] += part.vy * dt;
      this.positions[i + 2] += part.vz * dt;
    }
    const pos = this.points.geometry.getAttribute('position') as THREE.BufferAttribute;
    const col = this.points.geometry.getAttribute('color') as THREE.BufferAttribute;
    pos.needsUpdate = true;
    col.needsUpdate = true;
  }
}
