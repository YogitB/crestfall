import * as CANNON from 'cannon-es';
import { mudFactor, surfaceAt, terrainHeight, waterDepth, type Surface } from '../terrain/world';
import { wheelSteerRadians, yawRate } from '../input/axes';
import {
  engineRpm,
  gearRange,
  isEngineStalled,
  longitudinalForces,
  mudDragAccel,
  pressureDragAccel,
  pressureModifiers,
  signedSpeed,
  SURFACE_GRIP,
  tireGrip,
  axleTorqueSplit,
  waterDragAccel,
} from './physics';
import type { VehicleSpec } from './specs';
import { applyUpgrades, type UpgradeLevels } from './upgrades';

export interface DriveInput {
  throttle: number;
  /** +1 is the driver's right, -1 is the driver's left. */
  steerRight: number;
  brake: number;
  handbrake: boolean;
  lowRange: boolean;
  frontLock: boolean;
  rearLock: boolean;
  psi: number;
}

export interface WheelSample {
  surface: Surface;
  water: number;
  mud: number;
  inContact: boolean;
}

export interface WheelContact {
  inContact: boolean;
  x: number;
  y: number;
  z: number;
  sliding: boolean;
  bodyId: number;
}

export interface DriveReport {
  stalled: boolean;
  speed: number;
  rpm: number;
  maxSpeed: number;
}

const REST: WheelSample = { surface: 'grass', water: 0, mud: 0, inContact: false };

/**
 * Raycast 4x4.
 *
 * cannon-es shoots a ray down from each corner. The suspension spring
 * holds the chassis up, and friction at the hit pushes the truck around.
 * Because the rays are independent, one wheel can be up on a boulder
 * while the others stay down. That is the articulation you see.
 *
 * Wheel order is front-left, front-right, rear-left, rear-right.
 * Local +Z is the nose, local +Y is up.
 */
export class Rig {
  readonly body: CANNON.Body;
  readonly vehicle: CANNON.RaycastVehicle;
  readonly build: ReturnType<typeof applyUpgrades>;
  readonly contacts: WheelContact[] = [blankContact(), blankContact(), blankContact(), blankContact()];
  stalled = false;
  speed = 0;
  rpm = 0.15;

  constructor(
    private readonly world: CANNON.World,
    spec: VehicleSpec,
    levels: UpgradeLevels,
    x: number,
    y: number,
    z: number,
    yaw: number,
  ) {
    this.build = applyUpgrades(spec, levels);
    const build = this.build;
    this.body = new CANNON.Body({ mass: build.mass });
    this.body.allowSleep = false;
    this.body.linearDamping = 0.04;
    this.body.angularDamping = 0.55;
    // Physics yaw on this raycast chassis walks the heading even with the
    // wheel straight. Turning is applied in postStep, so lock that axis.
    this.body.angularFactor.set(1, 0, 1);
    // The collider is the frame, not the sheet metal. A full-length box
    // catches the ground when the nose lifts and pole-vaults the truck.
    const box = new CANNON.Box(new CANNON.Vec3(
      build.bodyWidth * 0.42,
      build.bodyHeight * 0.28,
      build.bodyLength * 0.32,
    ));
    this.body.addShape(box, new CANNON.Vec3(0, build.bodyHeight * 0.16, -0.05));
    this.body.position.set(x, y, z);
    this.body.quaternion.setFromEuler(0, yaw, 0);

    this.vehicle = new CANNON.RaycastVehicle({
      chassisBody: this.body,
      indexForwardAxis: 2,
      indexRightAxis: 0,
      indexUpAxis: 1,
    });

    const halfTrack = build.track / 2;
    const halfBase = build.wheelbase / 2;
    // Positive engine force pushes toward local -Z, so the steered
    // axle (indexes 0 and 1) lives on that end. The mesh is spun 180°
    // to match. See VehicleView.
    // Mount the wheels above the center of mass so the ray starts in clear
    // air. If the ray begins inside the ground it never hits, the belly
    // lands instead, and the truck forgets it has tires.
    const corners: [number, number, number][] = [
      [-halfTrack, 0.48, -halfBase],
      [halfTrack, 0.48, -halfBase],
      [-halfTrack, 0.48, halfBase],
      [halfTrack, 0.48, halfBase],
    ];
    for (let i = 0; i < corners.length; i++) {
      const [cx, cy, cz] = corners[i];
      this.vehicle.addWheel({
        radius: build.wheelRadius,
        directionLocal: new CANNON.Vec3(0, -1, 0),
        suspensionStiffness: build.suspensionStiffness,
        suspensionRestLength: build.suspensionRest,
        frictionSlip: build.friction,
        dampingRelaxation: 5.5,
        dampingCompression: 8,
        maxSuspensionForce: build.mass * 60,
        rollInfluence: build.rollInfluence,
        axleLocal: new CANNON.Vec3(1, 0, 0),
        chassisConnectionPointLocal: new CANNON.Vec3(cx, cy, cz),
        maxSuspensionTravel: build.suspensionTravel,
        customSlidingRotationalSpeed: -14,
        useCustomSlidingRotationalSpeed: true,
        isFrontWheel: i < 2,
      });
    }
    this.vehicle.addToWorld(world);
  }

  destroy(): void {
    this.vehicle.removeFromWorld(this.world);
  }

  place(x: number, y: number, z: number, yaw: number): void {
    this.body.position.set(x, y, z);
    this.body.previousPosition.set(x, y, z);
    this.body.interpolatedPosition.set(x, y, z);
    this.body.quaternion.setFromEuler(0, yaw, 0);
    this.body.previousQuaternion.copy(this.body.quaternion);
    this.body.interpolatedQuaternion.copy(this.body.quaternion);
    this.body.velocity.set(0, 0, 0);
    this.body.angularVelocity.set(0, 0, 0);
    this.body.force.set(0, 0, 0);
    this.body.torque.set(0, 0, 0);
    this.steerFiltered = 0;
  }

  forward(): { x: number; y: number; z: number } {
    // The nose is local -Z. That is the direction positive engine force pushes.
    const out = new CANNON.Vec3(0, 0, -1);
    this.body.vectorToWorldFrame(out, out);
    return { x: out.x, y: out.y, z: out.z };
  }

  /** World-space point on the front bumper, where the cable leaves the truck. */
  bumper(): { x: number; y: number; z: number } {
    const local = new CANNON.Vec3(0, 0.15, -(this.build.bodyLength / 2 + 0.2));
    const out = new CANNON.Vec3();
    this.body.pointToWorldFrame(local, out);
    return { x: out.x, y: out.y, z: out.z };
  }

  apply(input: DriveInput, samples: WheelSample[] = [REST, REST, REST, REST]): DriveReport {
    const wheels = [0, 1, 2, 3].map((i) => samples[i] ?? REST);
    const forward = this.forward();
    const velocity = this.body.velocity;
    const speed = signedSpeed(velocity.x, velocity.y, velocity.z, forward.x, forward.y, forward.z);
    const depth = intakeDepth(wheels, this.body.position.x, this.body.position.y, this.body.position.z);
    const stalled = isEngineStalled(depth, this.build.intake, this.build.hasSnorkel);
    const range = gearRange(input.lowRange);
    const pressure = pressureModifiers(input.psi);
    const maxSpeed = this.build.maxSpeed * range.speed * pressure.topSpeed;
    const commanded = longitudinalForces({
      throttle: input.throttle,
      brake: input.brake,
      handbrake: input.handbrake,
      speed,
      engineForce: this.build.engineForce * range.force,
      brakeForce: this.build.brakeForce,
      maxSpeed,
      stalled,
    });

    const grip = wheels.map((wheel) => Math.min(1, tireGrip(wheel.surface, input.psi, wheel.inContact)));
    const sign = commanded.engine < 0 ? -1 : 1;
    // Each axle gets half the engine. The diff then shares that half.
    const requested = Math.abs(commanded.engine) * 0.5;
    const front = axleTorqueSplit(requested, grip[0], grip[1], input.frontLock);
    const rear = axleTorqueSplit(requested, grip[2], grip[3], input.rearLock);
    const force = [front.left * sign, front.right * sign, rear.left * sign, rear.right * sign];

    const steered = this.filterSteer(input.steerRight);
    // While reversing, pointed front tires yaw the nose the wrong way.
    // The yaw torque below keeps "left" as the driver's left, so the
    // wheels stay straight until the truck is rolling forward again.
    const steer = speed < -0.35 ? 0 : wheelSteerRadians(steered, speed);
    for (let i = 0; i < 4; i++) {
      const info = this.vehicle.wheelInfos[i];
      const sample = wheels[i];
      info.frictionSlip = sample.inContact
        ? this.build.friction * SURFACE_GRIP[sample.surface] * pressure.grip
        : this.build.friction;
      this.vehicle.applyEngineForce(force[i], i);
      this.vehicle.setBrake(commanded.brake + (i >= 2 ? commanded.handbrake : 0), i);
      this.vehicle.setSteeringValue(i < 2 ? steer : 0, i);
    }

    this.applyDrag(input.psi, wheels);
    // The raycast engine shoves the chassis at ground level, which loops
    // a short truck onto its roof. This torque puts most of that moment
    // back. It does not stop a rollover on a side slope.
    this.counterWheelie(commanded.engine);
    this.speed = speed;
    this.stalled = stalled;
    this.rpm = engineRpm({
      speed,
      throttle: input.throttle,
      lowRange: input.lowRange,
      stalled,
      maxSpeed,
    });
    return { stalled, speed, rpm: this.rpm, maxSpeed };
  }

  /** Copy wheel hits from the step that just ran. Call this after world.step. */
  capture(): void {
    for (let i = 0; i < 4; i++) {
      const info = this.vehicle.wheelInfos[i];
      const hit = info.raycastResult;
      this.contacts[i] = {
        inContact: info.isInContact && !!hit.body,
        x: hit.hitPointWorld.x,
        y: hit.hitPointWorld.y,
        z: hit.hitPointWorld.z,
        sliding: info.sliding,
        bodyId: hit.body ? hit.body.id : -1,
      };
    }
  }

  private steerFiltered = 0;

  private filterSteer(steerRight: number): number {
    this.steerFiltered += (steerRight - this.steerFiltered) * 0.28;
    return this.steerFiltered;
  }

  /**
   * Wheel friction on this raycast chassis yaws at random, so that axis is
   * locked and steering is a small yaw step. Positive yaw is a left turn
   * from the driver's seat, in forward and in reverse.
   * Pitch and roll are only damped, so the suspension can still flex on a slope.
   */
  postStep(dt: number): void {
    const up = new CANNON.Vec3(0, 1, 0);
    this.body.vectorToWorldFrame(up, up);
    let grounded = 0;
    for (const contact of this.contacts) if (contact.inContact) grounded += 1;
    const local = new CANNON.Vec3();
    this.body.vectorToLocalFrame(this.body.angularVelocity, local);
    local.y = 0;
    // Drive torque walks the pitch a little every step. On the ground the
    // chassis pitch follows the slope instead, and the wheels still articulate.
    if (grounded >= 2) local.x = 0;
    if (up.y > 0.55) local.z *= Math.abs(this.speed) > 8 ? 0.2 : 0.55;
    this.body.vectorToWorldFrame(local, this.body.angularVelocity);
    if (grounded >= 2 && up.y > 0.35) this.matchSlope();

    const steering = Math.abs(this.steerFiltered) > 0.04 && up.y > 0.45;
    if (!steering) return;
    const delta = yawRate(this.steerFiltered, this.speed) * dt;
    const turn = new CANNON.Quaternion();
    turn.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), delta);
    turn.mult(this.body.quaternion, this.body.quaternion);
    this.body.quaternion.normalize();
  }

  /** Nudge pitch toward the ground under the truck. Roll is left alone. */
  private matchSlope(): void {
    const nose = this.forward();
    const horiz = Math.hypot(nose.x, nose.z) || 1;
    const bodyPitch = Math.atan2(nose.y, horiz);
    const reach = 1.5;
    const x = this.body.position.x;
    const z = this.body.position.z;
    const ahead = terrainHeight(x + (nose.x / horiz) * reach, z + (nose.z / horiz) * reach);
    const behind = terrainHeight(x - (nose.x / horiz) * reach, z - (nose.z / horiz) * reach);
    const groundPitch = Math.atan2(ahead - behind, reach * 2);
    let delta = groundPitch - bodyPitch;
    const maxStep = 0.05;
    if (delta > maxStep) delta = maxStep;
    if (delta < -maxStep) delta = -maxStep;
    if (Math.abs(delta) < 0.004) return;
    const right = new CANNON.Vec3(1, 0, 0);
    this.body.vectorToWorldFrame(right, right);
    const turn = new CANNON.Quaternion();
    turn.setFromAxisAngle(right, delta);
    turn.mult(this.body.quaternion, this.body.quaternion);
    this.body.quaternion.normalize();
  }

  private counterWheelie(engine: number): void {
    if (engine === 0) return;
    // Positive engine force lifts the nose. A small opposing torque
    // keeps the step from fighting matchSlope.
    const local = new CANNON.Vec3(engine * -0.12, 0, 0);
    const worldTorque = new CANNON.Vec3();
    this.body.vectorToWorldFrame(local, worldTorque);
    this.body.torque.vadd(worldTorque, this.body.torque);
  }

  private applyDrag(psi: number, wheels: WheelSample[]): void {
    const velocity = this.body.velocity;
    const horiz = Math.hypot(velocity.x, velocity.z);
    if (horiz < 0.2) return;
    let mud = 0;
    let water = 0;
    let count = 0;
    for (const wheel of wheels) {
      if (!wheel.inContact) continue;
      mud += wheel.mud;
      water += wheel.water;
      count += 1;
    }
    if (count === 0) return;
    const accel = Math.min(
      14,
      mudDragAccel(horiz, mud / count) + waterDragAccel(water / count, horiz) + pressureDragAccel(psi, horiz),
    );
    if (accel <= 0) return;
    const scale = (accel * this.body.mass) / horiz;
    this.body.applyForce(
      new CANNON.Vec3(-velocity.x * scale, 0, -velocity.z * scale),
      this.body.position,
    );
  }
}

export function sampleWheel(contact: WheelContact, terrainBodyId: number): WheelSample {
  if (!contact.inContact) return { ...REST };
  const surface: Surface = contact.bodyId !== terrainBodyId ? 'rock' : surfaceAt(contact.x, contact.z);
  // On the terrain itself, use the designed water depth. The heightfield
  // is a few centimeters off the analytic bed, which would otherwise
  // make a flooded lake look dry to the wheels.
  const bed = terrainHeight(contact.x, contact.z);
  const groundY = contact.bodyId === terrainBodyId ? bed : contact.y;
  return {
    surface,
    water: waterDepth(contact.x, contact.z, groundY),
    mud: mudFactor(contact.x, contact.z),
    inContact: true,
  };
}

function intakeDepth(wheels: WheelSample[], x: number, y: number, z: number): number {
  let depth = 0;
  let any = false;
  for (const wheel of wheels) {
    if (!wheel.inContact) continue;
    any = true;
    depth = Math.max(depth, wheel.water);
  }
  if (!any) depth = waterDepth(x, z, y);
  return depth;
}

function blankContact(): WheelContact {
  return { inContact: false, x: 0, y: 0, z: 0, sliding: false, bodyId: -1 };
}
