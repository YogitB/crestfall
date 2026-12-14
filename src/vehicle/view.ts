import * as THREE from 'three';
import type { VehicleShape } from './specs';
import type { TunedVehicle } from './upgrades';

export interface VehicleView {
  root: THREE.Group;
  wheels: THREE.Group[];
  axles: THREE.Mesh[];
  lights: THREE.SpotLight[];
  setPaint(hex: string): void;
  setSnorkel(on: boolean): void;
  dispose(): void;
}

/**
 * The art is built facing +Z, then spun 180° so it matches the physics
 * nose, which is local -Z (the direction the engine force actually pushes).
 */
export function createVehicleView(build: TunedVehicle, shape: VehicleShape, hex: string): VehicleView {
  const root = new THREE.Group();
  const art = new THREE.Group();
  art.rotation.y = Math.PI;
  root.add(art);

  const paint = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.55, metalness: 0.08 });
  const dark = new THREE.MeshStandardMaterial({ color: '#2b302e', roughness: 0.7, metalness: 0.2 });
  const metal = new THREE.MeshStandardMaterial({ color: '#8d9694', roughness: 0.35, metalness: 0.75 });
  const rubber = new THREE.MeshStandardMaterial({ color: '#1a1c1b', roughness: 0.92, metalness: 0.02 });
  const glass = new THREE.MeshStandardMaterial({
    color: '#16343a',
    roughness: 0.08,
    metalness: 0.15,
    transparent: true,
    opacity: 0.5,
  });
  const glow = new THREE.MeshStandardMaterial({ color: '#ffe1a8', emissive: '#ffe1a8', emissiveIntensity: 0.7 });

  if (shape === 'jeep') buildJeep(art, build, paint, dark, metal, glass, glow);
  else if (shape === 'pickup') buildPickup(art, build, paint, dark, metal, glass, glow);
  else if (shape === 'truck') buildTruck(art, build, paint, dark, metal, glass, glow);
  else buildBuggy(art, build, paint, dark, metal, glass, glow);

  const snorkel = buildSnorkel(build);
  snorkel.visible = build.hasSnorkel;
  art.add(snorkel);

  const wheels = [0, 1, 2, 3].map((index) => {
    const wheel = buildWheel(build.wheelRadius, index >= 2 ? 0.28 : 0.24, rubber, metal);
    if (build.dualRear && index >= 2) {
      const extra = buildWheel(build.wheelRadius, 0.22, rubber, metal);
      extra.position.x = index === 2 ? -0.28 : 0.28;
      wheel.add(extra);
    }
    wheel.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
    return wheel;
  });

  const axleGeo = new THREE.CylinderGeometry(0.05, 0.05, 1, 6);
  const axles = [0, 1].map(() => {
    const mesh = new THREE.Mesh(axleGeo, metal);
    mesh.castShadow = true;
    return mesh;
  });

  const lights: THREE.SpotLight[] = [];
  for (const side of [-1, 1]) {
    const spot = new THREE.SpotLight('#fff1d2', 0, 36, 0.55, 0.55, 1.2);
    spot.position.set(side * 0.38, 0.42, -build.bodyLength * 0.42);
    const target = new THREE.Object3D();
    target.position.set(side * 0.38, 0.05, -build.bodyLength * 0.42 - 10);
    root.add(spot, target);
    spot.target = target;
    lights.push(spot);
  }

  art.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });

  return {
    root,
    wheels,
    axles,
    lights,
    setPaint(next) {
      paint.color.set(next);
    },
    setSnorkel(on) {
      snorkel.visible = on;
    },
    dispose() {
      root.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.geometry.dispose();
        }
      });
      axleGeo.dispose();
      paint.dispose();
      dark.dispose();
      metal.dispose();
      rubber.dispose();
      glass.dispose();
      glow.dispose();
    },
  };
}

function buildSnorkel(build: TunedVehicle): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.045, build.bodyHeight + 0.85, 6),
    new THREE.MeshStandardMaterial({ color: '#1d1f1e', roughness: 0.6, metalness: 0.3 }),
  );
  mesh.position.set(-build.bodyWidth * 0.42, build.bodyHeight * 0.7, build.bodyLength * 0.18);
  return mesh;
}

function buildWheel(radius: number, width: number, rubber: THREE.Material, metal: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 18), rubber);
  tire.rotation.z = Math.PI / 2;
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.48, radius * 0.48, width * 0.72, 8), metal);
  rim.rotation.z = Math.PI / 2;
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.16, radius * 0.16, width + 0.04, 8), metal);
  hub.rotation.z = Math.PI / 2;
  group.add(tire, rim, hub);
  for (let i = 0; i < 6; i++) {
    const lug = new THREE.Mesh(new THREE.BoxGeometry(radius * 0.22, width * 0.92, radius * 0.16), rubber);
    const ang = (i / 6) * Math.PI * 2;
    lug.position.set(0, Math.cos(ang) * radius * 0.92, Math.sin(ang) * radius * 0.92);
    lug.lookAt(0, lug.position.y * 2, lug.position.z * 2);
    group.add(lug);
  }
  return group;
}

type Mat = THREE.Material;

function box(parent: THREE.Object3D, w: number, h: number, d: number, x: number, y: number, z: number, material: Mat): void {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
}

function buildJeep(art: THREE.Group, build: TunedVehicle, paint: Mat, dark: Mat, metal: Mat, glass: Mat, glow: Mat): void {
  const L = build.bodyLength;
  const W = build.bodyWidth;
  const H = build.bodyHeight;
  const wb = build.wheelbase;
  box(art, W * 0.86, H * 0.38, L * 0.92, 0, 0.22, 0, paint);
  box(art, W * 0.84, H * 0.2, L * 0.42, 0, H * 0.36, L * 0.26, paint);
  box(art, W * 0.78, H * 0.16, L * 0.18, 0, H * 0.48, L * 0.34, dark);
  box(art, W * 0.8, H * 0.58, L * 0.34, 0, H * 0.62, -L * 0.02, paint);
  box(art, W * 0.7, H * 0.08, L * 0.36, 0, H * 0.94, -L * 0.02, dark);
  box(art, W * 0.7, H * 0.36, 0.05, 0, H * 0.72, L * 0.15, glass);
  box(art, W * 0.62, H * 0.28, 0.04, 0, H * 0.66, -L * 0.18, glass);
  box(art, W * 1.02, 0.16, 0.22, 0, 0.28, L * 0.48, dark);
  box(art, W * 0.55, 0.22, 0.06, 0, 0.32, L * 0.5, metal);
  box(art, 0.16, 0.12, 0.08, -W * 0.28, 0.4, L * 0.5, glow);
  box(art, 0.16, 0.12, 0.08, W * 0.28, 0.4, L * 0.5, glow);
  box(art, W * 0.9, 0.12, 0.18, 0, 0.24, -L * 0.48, dark);
  for (const side of [-1, 1]) {
    for (const end of [1, -1]) {
      box(art, 0.28, 0.22, wb * 0.38, side * W * 0.52, 0.38, end * wb * 0.38, dark);
    }
    box(art, 0.08, 0.16, 0.22, side * W * 0.48, H * 0.7, L * 0.12, dark);
  }
  const spare = new THREE.Mesh(new THREE.CylinderGeometry(build.wheelRadius * 0.78, build.wheelRadius * 0.78, 0.18, 14), dark);
  spare.rotation.x = Math.PI / 2;
  spare.position.set(0, H * 0.55, -L * 0.5);
  art.add(spare);
  for (const side of [-1, 1]) {
    box(art, 0.07, H * 0.72, 0.07, side * W * 0.4, H * 0.62, -L * 0.04, metal);
  }
  box(art, W * 0.72, 0.06, 0.08, 0, H * 1.02, -L * 0.04, metal);
}

function buildPickup(art: THREE.Group, build: TunedVehicle, paint: Mat, dark: Mat, metal: Mat, glass: Mat, glow: Mat): void {
  const L = build.bodyLength;
  const W = build.bodyWidth;
  const H = build.bodyHeight;
  box(art, W, H * 0.4, L, 0, 0.1, 0, paint);
  box(art, W * 0.96, H * 0.32, L * 0.36, 0, H * 0.42, L * 0.28, paint);
  box(art, W * 0.92, H * 0.62, L * 0.32, 0, H * 0.62, L * 0.02, paint);
  box(art, W * 0.86, H * 0.28, L * 0.34, 0, H * 0.38, -L * 0.28, dark);
  box(art, W * 0.62, H * 0.38, 0.05, 0, H * 0.7, L * 0.16, glass);
  box(art, W * 0.5, H * 0.28, 0.04, 0, H * 0.62, -0.02, glass);
  box(art, 0.1, 0.12, 0.08, -W * 0.32, 0.36, L * 0.48, glow);
  box(art, 0.1, 0.12, 0.08, W * 0.32, 0.36, L * 0.48, glow);
  box(art, W * 1.02, 0.12, 0.22, 0, 0.16, L * 0.5, metal);
  box(art, 0.06, H * 0.35, L * 0.3, -W * 0.46, H * 0.4, -L * 0.28, metal);
  box(art, 0.06, H * 0.35, L * 0.3, W * 0.46, H * 0.4, -L * 0.28, metal);
}

function buildTruck(art: THREE.Group, build: TunedVehicle, paint: Mat, dark: Mat, metal: Mat, glass: Mat, glow: Mat): void {
  const L = build.bodyLength;
  const W = build.bodyWidth;
  const H = build.bodyHeight;
  box(art, W, H * 0.48, L, 0, 0.16, 0, paint);
  box(art, W * 1.02, H * 0.36, L * 0.28, 0, H * 0.5, L * 0.34, dark);
  box(art, W * 0.96, H * 0.7, L * 0.34, 0, H * 0.7, 0.05, paint);
  box(art, W * 0.9, H * 0.22, L * 0.32, 0, H * 0.42, -L * 0.3, dark);
  box(art, W * 0.55, H * 0.32, 0.05, 0, H * 0.78, L * 0.2, glass);
  box(art, W * 1.08, 0.18, 0.36, 0, 0.22, L * 0.5, metal);
  box(art, 0.14, 0.14, 0.1, -W * 0.32, 0.48, L * 0.46, glow);
  box(art, 0.14, 0.14, 0.1, W * 0.32, 0.48, L * 0.46, glow);
  box(art, W * 0.4, 0.16, 0.2, 0, H * 0.95, -0.1, dark);
  for (const side of [-1, 1]) {
    box(art, 0.08, H * 0.4, L * 0.28, side * W * 0.48, H * 0.45, -L * 0.28, metal);
  }
}

function buildBuggy(art: THREE.Group, build: TunedVehicle, paint: Mat, dark: Mat, metal: Mat, glass: Mat, glow: Mat): void {
  const L = build.bodyLength;
  const W = build.bodyWidth;
  const H = build.bodyHeight;
  box(art, W * 0.85, H * 0.45, L * 0.72, 0, 0.05, 0, paint);
  box(art, W * 0.55, 0.08, L * 0.35, 0, H * 0.55, L * 0.05, dark);
  box(art, 0.06, H * 0.7, 0.06, -W * 0.38, H * 0.35, L * 0.28, metal);
  box(art, 0.06, H * 0.7, 0.06, W * 0.38, H * 0.35, L * 0.28, metal);
  box(art, 0.06, H * 0.7, 0.06, -W * 0.38, H * 0.35, -L * 0.22, metal);
  box(art, 0.06, H * 0.7, 0.06, W * 0.38, H * 0.35, -L * 0.22, metal);
  box(art, W * 0.8, 0.05, 0.05, 0, H * 0.7, L * 0.28, metal);
  box(art, W * 0.8, 0.05, 0.05, 0, H * 0.7, -L * 0.22, metal);
  box(art, 0.05, 0.05, L * 0.55, -W * 0.38, H * 0.7, 0.02, metal);
  box(art, 0.05, 0.05, L * 0.55, W * 0.38, H * 0.7, 0.02, metal);
  box(art, W * 0.4, H * 0.28, 0.04, 0, H * 0.45, L * 0.2, glass);
  box(art, 0.08, 0.08, 0.06, -W * 0.2, 0.22, L * 0.4, glow);
  box(art, 0.08, 0.08, 0.06, W * 0.2, 0.22, L * 0.4, glow);
}
