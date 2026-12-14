import * as THREE from 'three';
import { terrainHeight } from '../terrain/world';

export type CameraMode = 'chase' | 'orbit';

/**
 * Chase sits behind the truck and only uses its yaw, so the camera does
 * not roll when the chassis does. Orbit is a free swing around the same
 * point. Both get pulled in if the mountain is in the way.
 */
export class CameraRig {
  mode: CameraMode = 'chase';
  distance = 8.6;
  private yaw = 0.4;
  private pitch = 0.42;
  private readonly smooth = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private photoTarget = new THREE.Vector3();
  private ready = false;

  constructor(private readonly camera: THREE.PerspectiveCamera) {}

  toggle(): void {
    this.mode = this.mode === 'chase' ? 'orbit' : 'chase';
  }

  drag(dx: number, dy: number): void {
    this.yaw -= dx * 0.005;
    this.pitch = Math.max(0.12, Math.min(1.25, this.pitch + dy * 0.004));
    this.mode = 'orbit';
  }

  zoom(delta: number): void {
    this.distance = Math.max(3.2, Math.min(22, this.distance + delta * 0.6));
  }

  update(
    dt: number,
    focus: THREE.Vector3,
    vehicleYaw: number,
    photo: boolean,
    move: THREE.Vector3,
  ): void {
    if (photo) {
      this.photoTarget.add(move);
      focus = this.photoTarget;
    } else {
      this.photoTarget.copy(focus);
    }
    const look = focus.clone();
    look.y += 1.35;

    let desired: THREE.Vector3;
    if (this.mode === 'chase' && !photo) {
      const back = this.distance;
      desired = new THREE.Vector3(
        focus.x - Math.sin(vehicleYaw) * back,
        focus.y + 2.4 + this.distance * 0.18,
        focus.z - Math.cos(vehicleYaw) * back,
      );
      this.yaw = vehicleYaw;
    } else {
      const cosPitch = Math.cos(this.pitch);
      desired = new THREE.Vector3(
        look.x + Math.sin(this.yaw) * Math.cos(this.pitch) * this.distance,
        look.y + Math.sin(this.pitch) * this.distance,
        look.z + Math.cos(this.yaw) * cosPitch * this.distance,
      );
    }
    desired = avoidTerrain(look, desired);
    if (!this.ready) {
      this.smooth.copy(desired);
      this.look.copy(look);
      this.ready = true;
    }
    const blend = 1 - Math.exp(-dt * (photo ? 6 : 4.5));
    this.smooth.lerp(desired, blend);
    this.look.lerp(look, blend);
    this.camera.position.copy(this.smooth);
    this.camera.lookAt(this.look);
  }

  cinematic(dt: number, time: number): void {
    const angle = time * 0.07;
    const x = Math.cos(angle) * 120 + 8;
    const z = Math.sin(angle) * 80 - 10;
    const y = Math.max(terrainHeight(x, z) + 26, 48);
    const desired = new THREE.Vector3(x, y, z);
    if (!this.ready) {
      this.smooth.copy(desired);
      this.ready = true;
    }
    this.smooth.lerp(desired, 1 - Math.exp(-dt * 0.45));
    this.camera.position.copy(this.smooth);
    this.camera.lookAt(12, 28, -30);
  }
}

function avoidTerrain(from: THREE.Vector3, to: THREE.Vector3): THREE.Vector3 {
  let scale = 1;
  for (let i = 1; i <= 8; i++) {
    const t = i / 8;
    const x = from.x + (to.x - from.x) * t;
    const y = from.y + (to.y - from.y) * t;
    const z = from.z + (to.z - from.z) * t;
    if (y < terrainHeight(x, z) + 1.4) {
      scale = Math.max(0.18, (i - 1) / 8);
      break;
    }
  }
  const pulled = from.clone().lerp(to, scale);
  const ground = terrainHeight(pulled.x, pulled.z) + 1.35;
  if (pulled.y < ground) pulled.y = ground;
  return pulled;
}
