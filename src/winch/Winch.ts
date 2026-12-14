import * as CANNON from 'cannon-es';
import * as THREE from 'three';
import { cableSag, reelIn, winchTension } from './cable';
import type { Rig } from '../vehicle/rig';

export interface Anchor {
  x: number;
  y: number;
  z: number;
  kind: 'tree' | 'rock';
}

/** Buckets anchors so a winch search does not scan every tree on the mountain. */
export class AnchorField {
  private readonly cells = new Map<string, Anchor[]>();
  private readonly size = 32;

  add(anchor: Anchor): void {
    const key = this.key(anchor.x, anchor.z);
    const list = this.cells.get(key);
    if (list) list.push(anchor);
    else this.cells.set(key, [anchor]);
  }

  nearest(x: number, z: number, maxDist: number): Anchor | null {
    const cx = Math.floor(x / this.size);
    const cz = Math.floor(z / this.size);
    let best: Anchor | null = null;
    let bestDist = maxDist;
    for (let ix = -2; ix <= 2; ix++) {
      for (let iz = -2; iz <= 2; iz++) {
        const list = this.cells.get(`${cx + ix},${cz + iz}`);
        if (!list) continue;
        for (const anchor of list) {
          const dist = Math.hypot(anchor.x - x, anchor.z - z);
          if (dist < bestDist && dist > 1.4) {
            bestDist = dist;
            best = anchor;
          }
        }
      }
    }
    return best;
  }

  private key(x: number, z: number): string {
    return `${Math.floor(x / this.size)},${Math.floor(z / this.size)}`;
  }
}

/**
 * A winch is a spring that only pulls. The motor shortens the rest length;
 * while the cable is longer than that, it tugs the bumper toward the anchor.
 */
export class Winch {
  anchor: Anchor | null = null;
  private rest = 0;
  private readonly segments: THREE.Mesh[] = [];
  readonly hint = new THREE.Mesh(
    new THREE.TorusGeometry(0.55, 0.06, 6, 16),
    new THREE.MeshBasicMaterial({ color: '#f0a202' }),
  );

  constructor(private readonly anchors: AnchorField, scene: THREE.Scene) {
    const geo = new THREE.CylinderGeometry(0.025, 0.025, 1, 5);
    const mat = new THREE.MeshStandardMaterial({ color: '#c4b49a', roughness: 0.6, metalness: 0.3 });
    for (let i = 0; i < 7; i++) {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      mesh.castShadow = true;
      scene.add(mesh);
      this.segments.push(mesh);
    }
    this.hint.visible = false;
    scene.add(this.hint);
  }

  get attached(): boolean {
    return this.anchor != null;
  }

  nearest(x: number, z: number, range: number): Anchor | null {
    return this.anchors.nearest(x, z, range);
  }

  toggle(rig: Rig): string {
    if (this.anchor) {
      this.detach();
      return 'Winch free.';
    }
    const bumper = rig.bumper();
    const anchor = this.anchors.nearest(bumper.x, bumper.z, rig.build.winchRange);
    if (!anchor) return 'No tree or rock in reach.';
    this.anchor = anchor;
    const dist = Math.hypot(anchor.x - bumper.x, anchor.y - bumper.y, anchor.z - bumper.z);
    this.rest = dist * 0.98;
    return `Winch on the ${anchor.kind}.`;
  }

  detach(): void {
    this.anchor = null;
    for (const segment of this.segments) segment.visible = false;
  }

  /** Pull, then draw the cable. Call once per physics step while attached. */
  pull(rig: Rig, dt: number): void {
    const anchor = this.anchor;
    if (!anchor) return;
    const bumper = rig.bumper();
    const dx = anchor.x - bumper.x;
    const dy = anchor.y - bumper.y;
    const dz = anchor.z - bumper.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist > rig.build.winchRange * 1.3) {
      this.detach();
      return;
    }
    const up = new CANNON.Vec3(0, 1, 0);
    rig.body.vectorToWorldFrame(up, up);
    if (up.y < 0.82) return;
    this.rest = reelIn(this.rest, 1.8, dt, 2.2);
    const force = Math.min(winchTension(dist, this.rest, 900, rig.build.winchForce), 2600);
    if (force > 0 && dist > 0.001) {
      // Pull from the center of mass. A tug on the bumper flips a short truck.
      rig.body.applyForce(
        new CANNON.Vec3((dx / dist) * force, Math.max(0, dy / dist) * force * 0.15, (dz / dist) * force),
        rig.body.position,
      );
    }
  }

  draw(rig: Rig): void {
    const anchor = this.anchor;
    if (!anchor) {
      for (const segment of this.segments) segment.visible = false;
      return;
    }
    const bumper = rig.bumper();
    const start = new THREE.Vector3(bumper.x, bumper.y, bumper.z);
    const end = new THREE.Vector3(anchor.x, anchor.y, anchor.z);
    const sag = cableSag(start.distanceTo(end), this.rest);
    const count = this.segments.length;
    for (let i = 0; i < count; i++) {
      const a = pointOnCable(start, end, i / count, sag);
      const b = pointOnCable(start, end, (i + 1) / count, sag);
      this.segments[i].visible = true;
      placeSegment(this.segments[i], a, b);
    }
  }

  showHint(anchor: Anchor | null): void {
    if (!anchor || this.anchor) {
      this.hint.visible = false;
      return;
    }
    this.hint.visible = true;
    this.hint.position.set(anchor.x, anchor.y + 0.4, anchor.z);
    this.hint.rotation.x = Math.PI / 2;
  }
}

function pointOnCable(start: THREE.Vector3, end: THREE.Vector3, t: number, sag: number): THREE.Vector3 {
  const point = start.clone().lerp(end, t);
  point.y -= Math.sin(t * Math.PI) * sag;
  return point;
}

const UP = new THREE.Vector3(0, 1, 0);

function placeSegment(mesh: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3): void {
  const delta = b.clone().sub(a);
  const length = Math.max(0.05, delta.length());
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.scale.set(1, length, 1);
  mesh.quaternion.setFromUnitVectors(UP, delta.multiplyScalar(1 / length));
}
