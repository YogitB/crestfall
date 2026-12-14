import * as CANNON from 'cannon-es';
import { MAP_HALF, MAP_SEGMENTS, MAP_SIZE, terrainHeight } from './world';

/**
 * cannon-es stores a heightfield on the local XY plane, with height along Z.
 * Rotating the body by -90° around X lays that height onto world Y.
 * After that rotation, grid index (i, j) lands at:
 *   x = -MAP_HALF + i * element
 *   z =  MAP_HALF - j * element
 *   y =  data[i][j]
 * The visual mesh is built from the same transformed points, so the
 * tires and the picture of the ground cannot drift apart.
 */

let cached: number[][] | null = null;

export function heightMatrix(): number[][] {
  if (cached) return cached;
  const points = MAP_SEGMENTS + 1;
  const element = MAP_SIZE / MAP_SEGMENTS;
  const data: number[][] = [];
  for (let i = 0; i < points; i++) {
    const column: number[] = [];
    for (let j = 0; j < points; j++) {
      const x = -MAP_HALF + i * element;
      const z = MAP_HALF - j * element;
      column.push(terrainHeight(x, z));
    }
    data.push(column);
  }
  cached = data;
  return data;
}

export function createPhysicsWorld(): CANNON.World {
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.81, 0) });
  world.broadphase = new CANNON.SAPBroadphase(world);
  world.allowSleep = true;
  world.defaultContactMaterial.friction = 0.45;
  world.defaultContactMaterial.restitution = 0;
  return world;
}

export function createTerrainBody(world: CANNON.World): CANNON.Body {
  const element = MAP_SIZE / MAP_SEGMENTS;
  const shape = new CANNON.Heightfield(heightMatrix(), { elementSize: element });
  const body = new CANNON.Body({ mass: 0 });
  body.addShape(shape);
  body.position.set(-MAP_HALF, 0, MAP_HALF);
  body.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  world.addBody(body);
  return body;
}
