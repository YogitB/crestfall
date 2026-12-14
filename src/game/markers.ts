import * as THREE from 'three';
import { LANDMARKS, TRAILS, type Trail } from '../terrain/map';
import { terrainHeight } from '../terrain/world';
import { makeLabel } from '../terrain/TerrainView';

export interface MarkerSets {
  landmarks: { id: string; mesh: THREE.Group; x: number; z: number }[];
  gates: { trail: Trail; mesh: THREE.Group; x: number; z: number; kind: 'start' | 'finish' }[];
}

const COLORS: Record<Trail['difficulty'], string> = {
  easy: '#7dcea0',
  medium: '#f0c14a',
  hard: '#e07a3d',
  extreme: '#d4534a',
};

export function buildMarkers(scene: THREE.Scene): MarkerSets {
  const gem = new THREE.MeshStandardMaterial({
    color: '#f0a202',
    emissive: '#f0a202',
    emissiveIntensity: 0.8,
    roughness: 0.3,
  });
  const landmarks = LANDMARKS.map((mark) => {
    const group = new THREE.Group();
    const y = terrainHeight(mark.x, mark.z);
    const stone = new THREE.Mesh(new THREE.OctahedronGeometry(0.38, 0), gem);
    stone.position.y = 1.15;
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.2, 2.2, 6, 1, true),
      new THREE.MeshBasicMaterial({ color: '#f0a202', transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false }),
    );
    beam.position.y = 1.6;
    group.add(stone, beam);
    group.position.set(mark.x, y, mark.z);
    scene.add(group);
    return { id: mark.id, mesh: group, x: mark.x, z: mark.z };
  });

  const gates = TRAILS.flatMap((trail) => [
    placeGate(scene, trail, 'start', trail.start.x, trail.start.z),
    placeGate(scene, trail, 'finish', trail.finish.x, trail.finish.z),
  ]);
  return { landmarks, gates };
}

function placeGate(
  scene: THREE.Scene,
  trail: Trail,
  kind: 'start' | 'finish',
  x: number,
  z: number,
): MarkerSets['gates'][number] {
  const y = terrainHeight(x, z);
  const group = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: '#6a4b32', roughness: 0.8 });
  const cloth = new THREE.MeshStandardMaterial({
    color: kind === 'start' ? COLORS[trail.difficulty] : '#f4efe4',
    emissive: kind === 'start' ? COLORS[trail.difficulty] : '#000000',
    emissiveIntensity: kind === 'start' ? 0.7 : 0.15,
    side: THREE.DoubleSide,
    roughness: 0.6,
  });
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 4.4, 6), wood);
    post.position.set(side * 2.4, 2.2, 0);
    post.castShadow = true;
    group.add(post);
  }
  const bar = new THREE.Mesh(new THREE.BoxGeometry(5.1, 0.14, 0.14), wood);
  bar.position.y = 4.2;
  group.add(bar);
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.05), cloth);
  banner.position.y = 3.5;
  group.add(banner);
  group.add(makeLabel(kind === 'start' ? trail.name : 'Finish', 0, 4.9, 0));
  group.position.set(x, y, z);
  scene.add(group);
  return { trail, mesh: group, x, z, kind };
}

export function bobMarkers(markers: MarkerSets, time: number): void {
  for (const mark of markers.landmarks) {
    const gem = mark.mesh.children[0];
    gem.rotation.y = time * 0.8;
    gem.position.y = 1.15 + Math.sin(time * 2 + mark.x) * 0.12;
  }
}
