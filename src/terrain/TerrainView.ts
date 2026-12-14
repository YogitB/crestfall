import * as CANNON from 'cannon-es';
import * as THREE from 'three';
import { hash2 } from '../math';
import { heightMatrix } from './collider';
import { GARAGE, LAKE, MAP_HALF, MAP_SEGMENTS, MAP_SIZE, ROAD, biomeColor, riverRibbon, terrainHeight } from './world';
import { scatterBoulders, scatterRocks, scatterTrees } from './scatter';
import { AnchorField } from '../winch/Winch';

export interface TerrainWorld {
  terrainBody: CANNON.Body;
  anchors: AnchorField;
  boulders: { mesh: THREE.Object3D; body: CANNON.Body }[];
  updateLod(camera: THREE.Vector3): void;
  water: THREE.Mesh[];
}

const ELEMENT = MAP_SIZE / MAP_SEGMENTS;

export function buildTerrain(scene: THREE.Scene, world: CANNON.World, terrainBody: CANNON.Body): TerrainWorld {
  const data = heightMatrix();
  const points = MAP_SEGMENTS + 1;
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(points * points * 3);
  const colors = new Float32Array(points * points * 3);
  const uvs = new Float32Array(points * points * 2);

  for (let j = 0; j < points; j++) {
    for (let i = 0; i < points; i++) {
      const index = i + j * points;
      const x = -MAP_HALF + i * ELEMENT;
      const z = MAP_HALF - j * ELEMENT;
      const y = data[i][j];
      positions[index * 3] = x;
      positions[index * 3 + 1] = y;
      positions[index * 3 + 2] = z;
      uvs[index * 2] = x * 0.08;
      uvs[index * 2 + 1] = z * 0.08;
    }
  }
  for (let j = 0; j < points; j++) {
    for (let i = 0; i < points; i++) {
      const index = i + j * points;
      const i0 = Math.max(0, i - 1);
      const i1 = Math.min(points - 1, i + 1);
      const j0 = Math.max(0, j - 1);
      const j1 = Math.min(points - 1, j + 1);
      const dhdx = (data[i1][j] - data[i0][j]) / ((i1 - i0) * ELEMENT || 1);
      const dhdz = (data[i][j0] - data[i][j1]) / ((j1 - j0) * ELEMENT || 1);
      const slope = Math.hypot(dhdx, dhdz);
      const x = positions[index * 3];
      const z = positions[index * 3 + 2];
      const shade = 0.45 + hash2(i, j) * 0.55;
      const color = biomeColor(x, z, data[i][j], slope, shade);
      colors[index * 3] = color.r;
      colors[index * 3 + 1] = color.g;
      colors[index * 3 + 2] = color.b;
    }
  }

  const indices: number[] = [];
  for (let j = 0; j < MAP_SEGMENTS; j++) {
    for (let i = 0; i < MAP_SEGMENTS; i++) {
      const a = i + j * points;
      const b = i + (j + 1) * points;
      const c = i + 1 + j * points;
      const d = i + 1 + (j + 1) * points;
      indices.push(a, c, b, c, d, b);
    }
  }
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const terrainMat = new THREE.MeshLambertMaterial({
    vertexColors: true,
    fog: false,
  });
  const terrain = new THREE.Mesh(geo, terrainMat);
  terrain.receiveShadow = true;
  terrain.castShadow = true;
  scene.add(terrain);

  const water = buildWater(scene);
  const anchors = new AnchorField();
  const trees = buildTrees(scene, anchors);
  buildRocks(scene);
  const boulders = buildBoulders(scene, world, anchors);
  buildCamp(scene);

  return {
    terrainBody,
    anchors,
    boulders,
    water,
    updateLod(camera) {
      trees.update(camera);
    },
  };
}

function buildWater(scene: THREE.Scene): THREE.Mesh[] {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        p.z += sin(position.x * 0.35 + uTime) * 0.05;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        float wave = sin(vUv.x * 36.0 + uTime) * sin(vUv.y * 28.0 - uTime * 0.8);
        vec3 col = mix(vec3(0.05, 0.22, 0.28), vec3(0.25, 0.55, 0.58), wave * 0.5 + 0.5);
        gl_FragColor = vec4(col, 0.72);
      }
    `,
  });
  const lake = new THREE.Mesh(new THREE.CircleGeometry(LAKE.radius * 0.98, 48), material);
  lake.rotation.x = -Math.PI / 2;
  lake.position.set(LAKE.x, LAKE.level + 0.08, LAKE.z);
  scene.add(lake);

  const ribbon = riverRibbon(6);
  const count = ribbon.left.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < count; i++) {
    const left = ribbon.left[i];
    const right = ribbon.right[i];
    positions.push(left.x, left.y, left.z, right.x, right.y, right.z);
    uvs.push(0, i * 0.2, 1, i * 0.2);
  }
  for (let i = 0; i < count - 1; i++) {
    const a = i * 2;
    index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const river = new THREE.Mesh(geo, material);
  scene.add(river);
  return [lake, river];
}

function buildTrees(scene: THREE.Scene, anchors: AnchorField): { update(camera: THREE.Vector3): void } {
  const trees = scatterTrees();
  const trunkGeo = new THREE.CylinderGeometry(0.14, 0.22, 2.1, 5);
  const pineGeo = new THREE.ConeGeometry(1.45, 3.4, 6);
  const topGeo = new THREE.ConeGeometry(1.05, 2.2, 6);
  const leafGeo = new THREE.IcosahedronGeometry(1.35, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#6a4e34', roughness: 0.9 });
  const pineMat = new THREE.MeshStandardMaterial({ color: '#2f6b3c', roughness: 0.82 });
  const leafMat = new THREE.MeshStandardMaterial({ color: '#4e8a3c', roughness: 0.82 });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, trees.length);
  const pines = new THREE.InstancedMesh(pineGeo, pineMat, trees.length);
  const tops = new THREE.InstancedMesh(topGeo, pineMat, trees.length);
  const leaves = new THREE.InstancedMesh(leafGeo, leafMat, trees.length);
  pines.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(trees.length * 3), 3);
  tops.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(trees.length * 3), 3);
  leaves.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(trees.length * 3), 3);
  const dummy = new THREE.Object3D();
  const pineColor = new THREE.Color();
  const leafColor = new THREE.Color();
  trees.forEach((tree, i) => {
    dummy.position.set(tree.x, tree.y + 0.9 * tree.scale, tree.z);
    dummy.rotation.set(0, tree.yaw, 0);
    dummy.scale.set(tree.scale, tree.scale, tree.scale);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    dummy.position.y = tree.y + (tree.kind === 'pine' ? 2.5 : 2.2) * tree.scale;
    dummy.scale.setScalar(tree.scale);
    dummy.updateMatrix();
    if (tree.kind === 'pine') {
      pines.setMatrixAt(i, dummy.matrix);
      leaves.setMatrixAt(i, hidden());
      dummy.position.y = tree.y + 3.7 * tree.scale;
      dummy.scale.setScalar(tree.scale * 0.72);
      dummy.updateMatrix();
      tops.setMatrixAt(i, dummy.matrix);
      pineColor.set(tree.snowy ? '#d5e2dc' : '#2f7a40');
      pines.setColorAt(i, pineColor);
      tops.setColorAt(i, pineColor);
    } else {
      leaves.setMatrixAt(i, dummy.matrix);
      pines.setMatrixAt(i, hidden());
      tops.setMatrixAt(i, hidden());
      leafColor.set('#5a9a48');
      leaves.setColorAt(i, leafColor);
    }
    anchors.add({ x: tree.x, y: tree.y + 1.5, z: tree.z, kind: 'tree' });
  });
  if (pines.instanceColor) pines.instanceColor.needsUpdate = true;
  if (tops.instanceColor) tops.instanceColor.needsUpdate = true;
  if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true;
  for (const mesh of [trunks, pines, tops, leaves]) {
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
  let frame = 0;
  return {
    update(camera) {
      frame += 1;
      if (frame % 12 !== 0) return;
      trees.forEach((tree, i) => {
        const dx = camera.x - tree.x;
        const dz = camera.z - tree.z;
        const dist = dx * dx + dz * dz;
        const far = dist > 240 * 240;
        const mid = dist > 130 * 130;
        dummy.position.set(tree.x, tree.y + 0.9 * tree.scale, tree.z);
        dummy.rotation.set(0, tree.yaw, 0);
        dummy.scale.set(far || mid ? 0 : tree.scale, far || mid ? 0 : tree.scale, far || mid ? 0 : tree.scale);
        dummy.updateMatrix();
        trunks.setMatrixAt(i, dummy.matrix);
        dummy.position.y = tree.y + (tree.kind === 'pine' ? 2.5 : 2.2) * tree.scale;
        const canopy = far ? 0 : tree.scale * (mid ? 0.85 : 1);
        dummy.scale.setScalar(canopy);
        dummy.updateMatrix();
        if (tree.kind === 'pine') {
          pines.setMatrixAt(i, dummy.matrix);
          dummy.position.y = tree.y + 3.7 * tree.scale;
          dummy.scale.setScalar(canopy * 0.72);
          dummy.updateMatrix();
          tops.setMatrixAt(i, dummy.matrix);
        } else {
          leaves.setMatrixAt(i, dummy.matrix);
        }
      });
      trunks.instanceMatrix.needsUpdate = true;
      pines.instanceMatrix.needsUpdate = true;
      tops.instanceMatrix.needsUpdate = true;
      leaves.instanceMatrix.needsUpdate = true;
    },
  };
}

function hidden(): THREE.Matrix4 {
  const o = new THREE.Object3D();
  o.scale.setScalar(0);
  o.updateMatrix();
  return o.matrix.clone();
}

function buildRocks(scene: THREE.Scene): void {
  const rocks = scatterRocks();
  if (rocks.length === 0) return;
  const geo = new THREE.DodecahedronGeometry(1, 0);
  const mat = new THREE.MeshStandardMaterial({ color: '#6d6a66', roughness: 0.95, flatShading: true });
  const mesh = new THREE.InstancedMesh(geo, mat, rocks.length);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  rocks.forEach((rock, i) => {
    dummy.position.set(rock.x, rock.y + rock.scale * 0.3, rock.z);
    dummy.rotation.set(rock.tilt, rock.yaw, rock.tilt * 0.5);
    dummy.scale.setScalar(rock.scale);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    color.set(rock.y > 60 ? '#d8e0dc' : i % 3 === 0 ? '#5c564e' : '#746c62');
    mesh.setColorAt(i, color);
  });
  mesh.receiveShadow = true;
  scene.add(mesh);
}

function buildBoulders(scene: THREE.Scene, world: CANNON.World, anchors: AnchorField): { mesh: THREE.Object3D; body: CANNON.Body }[] {
  const spawns = scatterBoulders();
  const out: { mesh: THREE.Object3D; body: CANNON.Body }[] = [];
  const rockMat = new THREE.MeshStandardMaterial({ color: '#5e5b57', roughness: 0.94, flatShading: true });
  for (const spawn of spawns) {
    const ground = terrainHeight(spawn.x, spawn.z);
    const from = new CANNON.Vec3(spawn.x, ground + 20, spawn.z);
    const to = new CANNON.Vec3(spawn.x, ground - 12, spawn.z);
    const hit = new CANNON.RaycastResult();
    world.raycastClosest(from, to, { skipBackfaces: true }, hit);
    const planted = hit.hasHit ? hit.hitPointWorld.y - spawn.radius * 0.2 : ground;
    const body = new CANNON.Body({ mass: 0 });
    if (spawn.box) {
      body.addShape(new CANNON.Box(new CANNON.Vec3(spawn.radius, spawn.radius * 0.65, spawn.radius * 0.85)));
    } else {
      body.addShape(new CANNON.Sphere(spawn.radius));
    }
    body.position.set(spawn.x, planted, spawn.z);
    body.quaternion.setFromEuler(spawn.box ? 0.2 : 0, spawn.yaw, 0);
    world.addBody(body);
    const mesh = spawn.box
      ? new THREE.Mesh(new THREE.BoxGeometry(spawn.radius * 2, spawn.radius * 1.3, spawn.radius * 1.7), rockMat)
      : new THREE.Mesh(new THREE.IcosahedronGeometry(spawn.radius, 1), rockMat);
    mesh.position.set(spawn.x, planted, spawn.z);
    mesh.quaternion.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    anchors.add({ x: spawn.x, y: planted + spawn.radius, z: spawn.z, kind: 'rock' });
    out.push({ mesh, body });
  }
  return out;
}

function buildCamp(scene: THREE.Scene): void {
  const wood = new THREE.MeshStandardMaterial({ color: '#6b4a32', roughness: 0.85 });
  const roof = new THREE.MeshStandardMaterial({ color: '#3e4a40', roughness: 0.7, metalness: 0.15 });
  const wall = new THREE.MeshStandardMaterial({ color: '#c4b496', roughness: 0.9 });
  const y = terrainHeight(GARAGE.x, GARAGE.z);
  const shed = new THREE.Group();
  const floor = new THREE.Mesh(new THREE.BoxGeometry(10, 0.2, 7), wood);
  floor.position.set(0, 0.1, 0);
  const back = new THREE.Mesh(new THREE.BoxGeometry(10, 3.4, 0.25), wall);
  back.position.set(0, 1.8, -3.3);
  const left = new THREE.Mesh(new THREE.BoxGeometry(0.25, 3.4, 7), wall);
  left.position.set(-4.9, 1.8, 0);
  const right = left.clone();
  right.position.x = 4.9;
  const top = new THREE.Mesh(new THREE.BoxGeometry(10.6, 0.2, 7.6), roof);
  top.position.set(0, 3.5, 0);
  shed.add(floor, back, left, right, top);
  shed.position.set(GARAGE.x, y, GARAGE.z);
  shed.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  scene.add(shed);

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(5, 2.8, 4), wall);
  cabin.position.set(GARAGE.x - 12, terrainHeight(GARAGE.x - 12, GARAGE.z + 6) + 1.4, GARAGE.z + 6);
  cabin.castShadow = true;
  cabin.receiveShadow = true;
  scene.add(cabin);
  scene.add(makeLabel('BASE CAMP', GARAGE.x, y + 4.4, GARAGE.z + 4));

  const fire = new THREE.PointLight('#ff9a3c', 2.2, 12, 2);
  fire.position.set(CAMP_FIRE.x, terrainHeight(CAMP_FIRE.x, CAMP_FIRE.z) + 0.6, CAMP_FIRE.z);
  scene.add(fire);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.7, 0.12, 6, 10),
    new THREE.MeshStandardMaterial({ color: '#6a6a68', roughness: 1 }),
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.set(CAMP_FIRE.x, terrainHeight(CAMP_FIRE.x, CAMP_FIRE.z) + 0.15, CAMP_FIRE.z);
  scene.add(ring);
  plantTrailPosts(scene);
}

/** White stakes along the first stretch of the camp road, so the way out is obvious. */
function plantTrailPosts(scene: THREE.Scene): void {
  const stake = new THREE.MeshStandardMaterial({ color: '#f2efe6', roughness: 0.7 });
  const cap = new THREE.MeshStandardMaterial({ color: '#e07a3d', emissive: '#e07a3d', emissiveIntensity: 0.35, roughness: 0.5 });
  const points = ROAD.slice(0, 3);
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const n = Math.max(1, Math.round(len / 8));
    const px = -(b.z - a.z) / (len || 1);
    const pz = (b.x - a.x) / (len || 1);
    for (let s = 0; s <= n; s++) {
      const t = s / n;
      const x = a.x + (b.x - a.x) * t + px * 3.4;
      const z = a.z + (b.z - a.z) * t + pz * 3.4;
      const y = terrainHeight(x, z);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.35, 5), stake);
      post.position.set(x, y + 0.65, z);
      post.castShadow = true;
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.22), cap);
      head.position.set(x, y + 1.35, z);
      scene.add(post, head);
    }
  }
}

const CAMP_FIRE = { x: GARAGE.x - 4, z: GARAGE.z + 8 };

export function makeLabel(text: string, x: number, y: number, z: number): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = 'rgba(12, 16, 12, 0.7)';
    ctx.fillRect(0, 8, 256, 48);
    ctx.fillStyle = '#f4efe4';
    ctx.font = '600 28px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(text, 128, 42);
  }
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false }),
  );
  sprite.position.set(x, y, z);
  sprite.scale.set(4.2, 1.05, 1);
  return sprite;
}
