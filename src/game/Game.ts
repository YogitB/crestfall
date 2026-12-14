import * as CANNON from 'cannon-es';
import * as THREE from 'three';
import { EngineAudio } from '../audio/EngineAudio';
import { CameraRig } from '../camera/CameraRig';
import { Particles } from '../fx/particles';
import { Sky } from '../fx/sky';
import { TireMarks } from '../fx/tireMarks';
import { loadSave, writeSave, type SaveData } from '../garage/save';
import { collectLandmark, finishTrail, purchasePaint, purchaseUpgrade, purchaseVehicle, selectPaint, selectVehicle } from '../garage/progression';
import { Input } from '../input/Input';
import { createPhysicsWorld, createTerrainBody } from '../terrain/collider';
import { TRAILS } from '../terrain/map';
import { buildTerrain } from '../terrain/TerrainView';
import { CAMP, GARAGE, MAP_HALF, slopeAt, terrainHeight, waterDepth } from '../terrain/world';
import { Interface, paintHex, type Handlers } from '../ui/Interface';
import { Minimap } from '../ui/minimap';
import { vehicleById } from '../vehicle/specs';
import { Rig, sampleWheel, type WheelSample } from '../vehicle/rig';
import { createVehicleView, type VehicleView } from '../vehicle/view';
import type { UpgradeKey } from '../vehicle/upgrades';
import { Winch } from '../winch/Winch';
import { bobMarkers, buildMarkers, type MarkerSets } from './markers';

const STEP = 1 / 60;

/**
 * Crestfall's loop: read the controls, ask the mountain what is under
 * each tire, hand that to the rig, step the physics world, then draw.
 */
export class Game {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly world = createPhysicsWorld();
  private readonly rigCamera: CameraRig;
  private readonly input = new Input();
  private readonly audio = new EngineAudio();
  private readonly ui: Interface;
  private readonly minimap: Minimap;
  private readonly sky: Sky;
  private readonly particles: Particles;
  private readonly marks: TireMarks;
  private readonly markers: MarkerSets;
  private readonly winch: Winch;
  private readonly terrainId: number;
  private readonly updateLod: (camera: THREE.Vector3) => void;
  private readonly water: THREE.Mesh[];
  private readonly clock = new THREE.Clock();

  private save: SaveData;
  private rig: Rig | null = null;
  private view: VehicleView | null = null;
  private mode: 'menu' | 'play' = 'menu';
  private paused = false;
  private photo = false;
  private garageOpen = false;
  private journalOpen = false;
  private helpOpen = false;
  private timeOfDay = 0.46;
  private activeTrail: string | null = null;
  private toast = '';
  private toastLife = 0;
  private hint = 'Green gate ahead. W drives forward. A turns left, D turns right.';
  private coach = 14;
  private stuck = 0;
  private accumulator = 0;
  private elapsed = 0;
  private boot = 0;
  private readonly focus = new THREE.Vector3();
  private markCooldown = 0;

  constructor(root: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    root.append(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.15, 700);
    this.rigCamera = new CameraRig(this.camera);
    this.scene.fog = new THREE.Fog('#6b8e96', 170, 460);
    this.sky = new Sky(this.scene);
    const terrainBody = createTerrainBody(this.world);
    const terrain = buildTerrain(this.scene, this.world, terrainBody);
    this.terrainId = terrainBody.id;
    this.updateLod = (camera) => terrain.updateLod(camera);
    this.water = terrain.water;
    this.winch = new Winch(terrain.anchors, this.scene);
    this.markers = buildMarkers(this.scene);
    this.particles = new Particles(this.scene);
    this.marks = new TireMarks(this.scene);
    this.save = loadSave(localStorage);
    this.ui = new Interface(root, this.handlers());
    this.minimap = new Minimap(this.ui.minimap);
    this.input.bindLook(this.renderer.domElement);
    this.input.bindTouch(this.ui.root);
    this.spawn(CAMP.x, CAMP.z, CAMP.yaw);
    this.hideFound();

    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });

    this.frame = () => {
      const dt = Math.min(0.05, this.clock.getDelta());
      this.elapsed += dt;
      this.timeOfDay = (this.timeOfDay + dt / 220) % 1;
      this.input.poll();
      this.handleActions();
      const simulating = this.simulating();
      if (this.boot < 1.2) {
        this.boot += dt;
        this.step(STEP);
      } else if (simulating) {
        this.accumulator += dt;
        let guard = 0;
        while (this.accumulator >= STEP && guard < 4) {
          this.step(STEP);
          this.accumulator -= STEP;
          guard += 1;
        }
      }
      this.animate(dt);
      this.renderer.render(this.scene, this.camera);
      requestAnimationFrame(this.frame);
    };
  }

  private frame: (now: number) => void = () => {};

  start(): void {
    this.clock.getDelta();
    requestAnimationFrame(this.frame);
    if (import.meta.env.DEV) {
      const debug = {
        teleport: (x: number, z: number) => this.recoverAt(x, z, this.saveYaw()),
        settle: () => {
          for (let i = 0; i < 90; i++) {
            this.input.poll();
            this.step(STEP);
          }
        },
        burst: (n: number) => {
          const steps = Math.max(1, Math.min(30, n));
          for (let i = 0; i < steps; i++) {
            this.input.poll();
            this.step(STEP);
          }
        },
        status: () => this.status(),
        addCoins: (n: number) => {
          this.save = { ...this.save, coins: this.save.coins + n };
          this.persist();
        },
        setTime: (t: number) => {
          this.timeOfDay = t;
        },
      };
      (window as unknown as { __crestfall?: typeof debug }).__crestfall = debug;
    }
  }

  private step(dt: number): void {
    const rig = this.rig;
    if (!rig) return;
    const samples = rig.contacts.map((contact) => sampleWheel(contact, this.terrainId));
    const driving = this.simulating();
    rig.apply(
      {
        throttle: driving ? this.input.throttle : 0,
        steerRight: driving ? this.input.steer : 0,
        brake: driving ? this.input.brake : 0.2,
        handbrake: driving ? this.input.handbrake : false,
        lowRange: this.save.lowRange,
        frontLock: this.save.frontLock,
        rearLock: this.save.rearLock,
        psi: this.save.psi,
      },
      samples,
    );
    if (this.winch.attached) this.winch.pull(rig, dt);
    this.world.step(dt);
    rig.postStep(dt);
    rig.capture();
    if (driving) {
      this.feelTheGround(dt);
      this.checkLandmarks();
      this.checkTrails();
      this.fxFromWheels(samples);
    }
  }

  private animate(dt: number): void {
    const rig = this.rig;
    if (!rig || !this.view) return;
    this.syncTruck();
    bobMarkers(this.markers, this.elapsed);
    const focus = this.focus.set(rig.body.position.x, rig.body.position.y, rig.body.position.z);
    const light = this.sky.update(this.timeOfDay, focus, dt);
    this.renderer.toneMappingExposure = light.exposure;
    const fog = this.scene.fog;
    if (fog instanceof THREE.Fog) {
      fog.color.setRGB(light.fog[0], light.fog[1], light.fog[2]);
      fog.near = light.fogNear;
      fog.far = light.fogFar;
    }
    for (const spot of this.view.lights) spot.intensity = light.headlight * 6;
    const material = this.water[0]?.material as THREE.ShaderMaterial | undefined;
    if (material) material.uniforms.uTime.value = this.elapsed;
    this.particles.update(dt);
    const nose = rig.forward();
    const heading = Math.atan2(nose.x, -nose.z);
    const vehicleYaw = Math.atan2(nose.x, nose.z);
    const look = this.input.takeLook();
    this.rigCamera.invertY = this.save.invertCameraY;
    if (this.mode === 'play' && (this.rigCamera.mode === 'orbit' || this.photo)) this.rigCamera.drag(look.x, look.y);
    this.rigCamera.zoom(this.input.takeZoom());
    if (this.mode === 'menu') this.rigCamera.cinematic(dt, this.elapsed);
    else {
      const move = new THREE.Vector3();
      if (this.photo) {
        const speed = 8 * dt;
        if (this.input.throttle > 0) move.z -= speed;
        if (this.input.throttle < 0) move.z += speed;
        if (this.input.steer < 0) move.x -= speed;
        if (this.input.steer > 0) move.x += speed;
        move.applyQuaternion(this.camera.quaternion);
      }
      this.rigCamera.update(dt, focus, vehicleYaw, this.photo, move);
    }
    this.updateLod(this.camera.position);
    this.ui.setPhoto(this.photo);
    this.ui.showMenu(this.mode === 'menu' && this.boot >= 1.2);
    if (this.toastLife > 0) this.toastLife -= dt;
    else this.toast = '';
    const bumper = rig.bumper();
    const near = this.winch.attached ? null : this.nearestAnchor(bumper.x, bumper.z);
    this.winch.showHint(this.mode === 'play' ? near : null);
    this.winch.draw(rig);
    this.audio.update(rig.rpm, this.input.throttle, this.winch.attached);
    const trail = TRAILS.find((item) => item.id === this.activeTrail);
    this.ui.setHud({
      speed: rig.speed,
      lowRange: this.save.lowRange,
      frontLock: this.save.frontLock,
      rearLock: this.save.rearLock,
      psi: this.save.psi,
      coins: this.save.coins,
      stalled: rig.stalled,
      hint: this.hint,
      toast: this.toastLife > 0 ? this.toast : '',
      winch: this.winchLabel(bumper.x, bumper.y, bumper.z),
      trail: trail ? `${trail.name} — reach the pale gate` : '',
      found: this.save.found.length,
      heading,
    });
    this.minimap.draw(rig.body.position.x, rig.body.position.z, heading, this.save, this.activeTrail);
  }

  private syncTruck(): void {
    const rig = this.rig;
    const view = this.view;
    if (!rig || !view) return;
    view.root.position.set(rig.body.position.x, rig.body.position.y, rig.body.position.z);
    view.root.quaternion.set(rig.body.quaternion.x, rig.body.quaternion.y, rig.body.quaternion.z, rig.body.quaternion.w);
    for (let i = 0; i < 4; i++) {
      rig.vehicle.updateWheelTransform(i);
      const transform = rig.vehicle.wheelInfos[i].worldTransform;
      view.wheels[i].position.set(transform.position.x, transform.position.y, transform.position.z);
      view.wheels[i].quaternion.set(transform.quaternion.x, transform.quaternion.y, transform.quaternion.z, transform.quaternion.w);
    }
    linkAxle(view.axles[0], view.wheels[0].position, view.wheels[1].position);
    linkAxle(view.axles[1], view.wheels[2].position, view.wheels[3].position);
  }

  private feelTheGround(dt: number): void {
    const rig = this.rig;
    if (!rig) return;
    const speed = Math.abs(rig.speed);
    if (this.input.throttle > 0.55 && speed < 0.45 && !rig.stalled) this.stuck += dt;
    else this.stuck = Math.max(0, this.stuck - dt);
    const up = new CANNON.Vec3(0, 1, 0);
    rig.body.vectorToWorldFrame(up, up);
    const slope = slopeAt(rig.body.position.x, rig.body.position.z);
    const nearCamp = Math.hypot(rig.body.position.x - GARAGE.x, rig.body.position.z - GARAGE.z) < 18;
    if (rig.body.position.y < 2 || Math.abs(rig.body.position.x) > MAP_HALF - 6 || Math.abs(rig.body.position.z) > MAP_HALF - 6) {
      this.recover();
      return;
    }
    if (this.coach > 0 && up.y > 0.75 && !rig.stalled) {
      this.coach -= dt;
      this.hint = 'Green gate ahead. W drives forward. A turns left, D turns right.';
      return;
    }
    if (up.y < 0.35) this.hint = 'Rolled over. V puts you back on the tires.';
    else if (rig.stalled) this.hint = 'The intake is underwater. Back out, or fit a snorkel.';
    else if (this.stuck > 1.3 && !this.save.frontLock && !this.save.rearLock) this.hint = 'A tire is spinning free. Lock a diff — F or R.';
    else if (this.stuck > 1.3) this.hint = 'Winch to a tree or a rock — X.';
    else if (slope > 0.42 && !this.save.lowRange && this.input.throttle > 0.4) this.hint = 'Steep ground. Shift into low range.';
    else if (nearCamp) this.hint = 'E — garage';
    else if (this.hint.startsWith('Rolled') || this.hint.startsWith('The intake') || this.hint.startsWith('A tire') || this.hint.startsWith('Winch') || this.hint.startsWith('Steep') || this.hint.startsWith('E —')) {
      this.hint = '';
    }
  }

  private fxFromWheels(samples: WheelSample[]): void {
    const rig = this.rig;
    if (!rig || this.markCooldown > 0) {
      if (this.markCooldown > 0) this.markCooldown -= 1;
    }
    const speed = Math.abs(rig?.speed ?? 0);
    rig?.contacts.forEach((contact, index) => {
      if (!contact.inContact || speed < 1.2) return;
      const sample = samples[index];
      if (!sample) return;
      if (index === 0 || index === 3) this.particles.spawn(contact.x, contact.y, contact.z, sample.surface, speed);
      if (this.markCooldown <= 0 && (sample.surface === 'dirt' || sample.surface === 'mud' || sample.surface === 'grass')) {
        const nose = rig.forward();
        this.marks.drop(contact.x, contact.y, contact.z, Math.atan2(nose.x, nose.z));
      }
    });
    if (this.markCooldown <= 0) this.markCooldown = 3;
  }

  private checkLandmarks(): void {
    const rig = this.rig;
    if (!rig) return;
    for (const mark of this.markers.landmarks) {
      if (this.save.found.includes(mark.id) || !mark.mesh.visible) continue;
      const dist = Math.hypot(rig.body.position.x - mark.x, rig.body.position.z - mark.z);
      if (dist > 3.3) continue;
      const result = collectLandmark(this.save, mark.id);
      this.save = result.save;
      mark.mesh.visible = false;
      if (result.landmark) this.say(`+${result.coinsGained} — ${result.landmark.name}`);
      this.persist();
    }
  }

  private checkTrails(): void {
    const rig = this.rig;
    if (!rig) return;
    for (const gate of this.markers.gates) {
      const dist = Math.hypot(rig.body.position.x - gate.x, rig.body.position.z - gate.z);
      if (dist > 5.2) continue;
      if (gate.kind === 'start') {
        if (this.activeTrail !== gate.trail.id) {
          this.activeTrail = gate.trail.id;
          this.say(`${gate.trail.name}. ${gate.trail.blurb}`);
        }
      } else if (this.activeTrail === gate.trail.id) {
        const result = finishTrail(this.save, gate.trail.id);
        this.save = result.save;
        this.activeTrail = null;
        this.say(result.already ? `${gate.trail.name} is already in the journal.` : `+${result.coinsGained} — ${gate.trail.name} finished.`);
        this.persist();
      }
    }
  }

  private handleActions(): void {
    if (this.mode !== 'play') return;
    if (this.input.consume('pause')) this.setPaused(!this.paused);
    if (this.input.consume('help')) {
      this.helpOpen = !this.helpOpen;
      this.ui.showHelp(this.helpOpen);
    }
    if (this.input.consume('journal')) {
      this.journalOpen = !this.journalOpen;
      this.ui.showJournal(this.journalOpen, this.save);
    }
    if (this.input.consume('photo')) this.photo = !this.photo;
    if (this.input.consume('mute')) this.audio.setMuted(!this.audio.muted);
    if (this.overlay()) return;
    if (this.input.consume('range')) {
      this.save = { ...this.save, lowRange: !this.save.lowRange };
      this.say(this.save.lowRange ? 'Low range.' : 'High range.');
      this.persist();
    }
    if (this.input.consume('diffFront')) {
      this.save = { ...this.save, frontLock: !this.save.frontLock };
      this.say(this.save.frontLock ? 'Front diff locked.' : 'Front diff open.');
      this.persist();
    }
    if (this.input.consume('diffRear')) {
      this.save = { ...this.save, rearLock: !this.save.rearLock };
      this.say(this.save.rearLock ? 'Rear diff locked.' : 'Rear diff open.');
      this.persist();
    }
    if (this.input.consume('psiDown')) this.changePsi(-2);
    if (this.input.consume('psiUp')) this.changePsi(2);
    if (this.input.consume('winch') && this.rig) this.say(this.winch.toggle(this.rig));
    if (this.input.consume('recover')) this.recover();
    if (this.input.consume('camera')) this.rigCamera.toggle();
    if (this.input.consume('interact') && this.rig) {
      const dist = Math.hypot(this.rig.body.position.x - GARAGE.x, this.rig.body.position.z - GARAGE.z);
      if (dist < 18) this.openGarage();
      else this.say('The garage is back at camp.');
    }
  }

  private handlers(): Handlers {
    return {
      play: () => {
        this.audio.start();
        this.mode = 'play';
        this.paused = false;
        this.rigCamera.cut();
        this.ui.showMenu(false);
      },
      resume: () => this.setPaused(false),
      quit: () => {
        this.mode = 'menu';
        this.setPaused(false);
        this.ui.showMenu(true);
      },
      recover: () => {
        this.recover();
        this.setPaused(false);
      },
      camp: () => {
        this.recoverAt(CAMP.x, CAMP.z, CAMP.yaw);
        this.openGarage();
      },
      buyVehicle: (id) => this.afterPurchase(purchaseVehicle(this.save, id), true),
      driveVehicle: (id) => this.afterPurchase(selectVehicle(this.save, id), true),
      buyUpgrade: (key: UpgradeKey) => this.afterPurchase(purchaseUpgrade(this.save, this.save.vehicleId, key), true),
      buyPaint: (id) => this.afterPurchase(purchasePaint(this.save, id), false),
      selectPaint: (id) => {
        const result = selectPaint(this.save, this.save.vehicleId, id);
        if (!result.ok) return;
        this.save = result.save;
        this.view?.setPaint(paintHex(id));
        this.persist();
        this.ui.showGarage(true, this.save);
      },
      dismiss: (which) => {
        if (which === 'help') this.helpOpen = false;
        if (which === 'journal') this.journalOpen = false;
      },
      setInvertY: (on) => {
        this.save = { ...this.save, invertCameraY: on };
        this.rigCamera.invertY = on;
        this.persist();
      },
    };
  }

  private afterPurchase(result: { save: SaveData; ok: boolean; reason?: string }, rebuild: boolean): void {
    if (!result.ok) {
      this.say(result.reason === 'broke' ? 'Not enough coins.' : result.reason === 'max' ? 'That upgrade is finished.' : 'Already yours.');
      return;
    }
    const previous = this.save.vehicleId;
    this.save = result.save;
    this.persist();
    if (rebuild && (previous !== this.save.vehicleId || true)) this.spawn(CAMP.x, CAMP.z, CAMP.yaw);
    this.view?.setSnorkel(this.rig?.build.hasSnorkel ?? false);
    this.ui.showGarage(true, this.save);
    this.say('Garage updated.');
  }

  private openGarage(): void {
    this.garageOpen = true;
    this.paused = true;
    this.ui.showPause(false);
    this.ui.showGarage(true, this.save);
  }

  private setPaused(paused: boolean): void {
    this.paused = paused;
    this.garageOpen = false;
    this.journalOpen = false;
    this.helpOpen = false;
    this.ui.showPause(paused && this.mode === 'play', this.save.invertCameraY);
    this.ui.showGarage(false, null);
    this.ui.showJournal(false, this.save);
    this.ui.showHelp(false);
  }

  private simulating(): boolean {
    return this.mode === 'play' && !this.paused && !this.photo && !this.garageOpen && !this.journalOpen && !this.helpOpen && !document.hidden;
  }

  private overlay(): boolean {
    return this.paused || this.garageOpen || this.journalOpen || this.helpOpen;
  }

  private spawn(x: number, z: number, yaw: number): void {
    const spec = vehicleById(this.save.vehicleId) ?? vehicleById('trail-wren');
    if (!spec) return;
    this.view?.dispose();
    this.view?.root.removeFromParent();
    this.view?.wheels.forEach((wheel) => wheel.removeFromParent());
    this.view?.axles.forEach((axle) => axle.removeFromParent());
    this.rig?.destroy();
    const levels = this.save.upgrades[spec.id] ?? { lift: 0, tires: 0, snorkel: 0, engine: 0, winch: 0 };
    const y = terrainHeight(x, z) + spec.wheelRadius + spec.suspensionRest + 1.4;
    this.rig = new Rig(this.world, spec, levels, x, y, z, yaw);
    const hex = paintHex(this.save.paint[spec.id] ?? spec.paint);
    this.view = createVehicleView(this.rig.build, spec.shape, hex);
    this.scene.add(this.view.root, ...this.view.wheels, ...this.view.axles);
    this.winch.detach();
  }

  private recover(): void {
    if (!this.rig) return;
    this.recoverAt(this.rig.body.position.x, this.rig.body.position.z, this.saveYaw());
    this.say('Recovered.');
  }

  private recoverAt(x: number, z: number, yaw: number): void {
    const clampedX = Math.max(-MAP_HALF + 12, Math.min(MAP_HALF - 12, x));
    const clampedZ = Math.max(-MAP_HALF + 12, Math.min(MAP_HALF - 12, z));
    this.rig?.place(clampedX, terrainHeight(clampedX, clampedZ) + 2.4, clampedZ, yaw);
  }

  private saveYaw(): number {
    const nose = this.rig?.forward();
    if (!nose) return CAMP.yaw;
    return Math.atan2(-nose.x, -nose.z);
  }

  private changePsi(delta: number): void {
    const psi = Math.max(10, Math.min(36, this.save.psi + delta));
    this.save = { ...this.save, psi };
    this.say(`${psi} psi.`);
    this.persist();
  }

  private hideFound(): void {
    for (const mark of this.markers.landmarks) {
      if (this.save.found.includes(mark.id)) mark.mesh.visible = false;
    }
  }

  private nearestAnchor(x: number, z: number) {
    return this.winch.attached || !this.rig ? null : this.winch.nearest(x, z, this.rig.build.winchRange);
  }

  private winchAnchor(x: number, z: number) {
    return this.winch.nearest(x, z, this.rig?.build.winchRange ?? 16);
  }

  private winchLabel(x: number, y: number, z: number): string {
    if (this.winch.anchor) {
      const anchor = this.winch.anchor;
      return `WINCH ${Math.hypot(anchor.x - x, anchor.y - y, anchor.z - z).toFixed(0)}m`;
    }
    const near = this.winchAnchor(x, z);
    if (!near) return 'NO ANCHOR';
    return `${near.kind.toUpperCase()} ${Math.hypot(near.x - x, near.z - z).toFixed(0)}m`;
  }

  private say(text: string): void {
    this.toast = text;
    this.toastLife = 3.2;
  }

  private persist(): void {
    writeSave(localStorage, this.save);
  }

  private upDot(): number {
    const rig = this.rig;
    if (!rig) return 1;
    const up = new CANNON.Vec3(0, 1, 0);
    rig.body.vectorToWorldFrame(up, up);
    return up.y;
  }

  private status() {
    const rig = this.rig;
    return {
      x: rig?.body.position.x ?? 0,
      y: rig?.body.position.y ?? 0,
      z: rig?.body.position.z ?? 0,
      speed: rig?.speed ?? 0,
      stalled: rig?.stalled ?? false,
      coins: this.save.coins,
      found: this.save.found.slice(),
      trails: this.save.trails.slice(),
      vehicle: this.save.vehicleId,
      snorkel: rig?.build.hasSnorkel ?? false,
      winch: this.winch.attached,
      water: rig ? waterDepth(rig.body.position.x, rig.body.position.z, terrainHeight(rig.body.position.x, rig.body.position.z)) : 0,
      grounded: rig?.contacts.filter((contact) => contact.inContact).length ?? 0,
      up: this.upDot(),
      ids: rig?.contacts.map((contact) => contact.bodyId) ?? [],
      terrain: this.terrainId,
      lowRange: this.save.lowRange,
    };
  }
}

function linkAxle(mesh: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3): void {
  const delta = b.clone().sub(a);
  const length = Math.max(0.2, delta.length());
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.scale.set(1, length, 1);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.multiplyScalar(1 / length));
}
