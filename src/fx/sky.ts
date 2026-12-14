import * as THREE from 'three';
import { daylight, type Daylight } from './daylight';

export class Sky {
  readonly mesh: THREE.Mesh;
  readonly sun: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  readonly ambient: THREE.AmbientLight;
  private readonly clouds: THREE.Mesh[] = [];
  private readonly uniforms: {
    uTop: { value: THREE.Color };
    uHorizon: { value: THREE.Color };
    uSun: { value: THREE.Vector3 };
  };

  constructor(scene: THREE.Scene) {
    this.uniforms = {
      uTop: { value: new THREE.Color() },
      uHorizon: { value: new THREE.Color() },
      uSun: { value: new THREE.Vector3() },
    };
    this.mesh = new THREE.Mesh(
      new THREE.SphereGeometry(520, 28, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: this.uniforms,
        vertexShader: `
          varying vec3 vDir;
          void main() {
            vDir = position;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 uTop;
          uniform vec3 uHorizon;
          uniform vec3 uSun;
          varying vec3 vDir;
          void main() {
            vec3 dir = normalize(vDir);
            float h = clamp(dir.y * 0.85 + 0.15, 0.0, 1.0);
            vec3 col = mix(uHorizon, uTop, smoothstep(0.0, 0.7, h));
            float sun = pow(max(dot(dir, normalize(uSun)), 0.0), 48.0);
            col += vec3(1.0, 0.9, 0.7) * sun;
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      }),
    );
    scene.add(this.mesh);

    this.sun = new THREE.DirectionalLight('#fff4dd', 2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.near = 4;
    this.sun.shadow.camera.far = 140;
    this.sun.shadow.camera.left = -42;
    this.sun.shadow.camera.right = 42;
    this.sun.shadow.camera.top = 42;
    this.sun.shadow.camera.bottom = -42;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.035;
    scene.add(this.sun, this.sun.target);

    this.hemi = new THREE.HemisphereLight('#9ec0ea', '#3a6a32', 0.45);
    this.ambient = new THREE.AmbientLight('#fff4e4', 0.28);
    scene.add(this.hemi, this.ambient);

    const cloudMap = cloudTexture();
    for (let i = 0; i < 7; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: cloudMap,
        transparent: true,
        depthWrite: false,
        opacity: 0.35,
      });
      const cloud = new THREE.Mesh(new THREE.PlaneGeometry(40 + (i % 3) * 18, 16 + (i % 2) * 8), mat);
      cloud.position.set(-80 + i * 28, 70 + (i % 3) * 8, -40 + (i % 4) * 30);
      cloud.lookAt(cloud.position.x, 0, cloud.position.z + 10);
      scene.add(cloud);
      this.clouds.push(cloud);
    }
  }

  update(time: number, focus: THREE.Vector3, dt: number): Daylight {
    const light = daylight(time);
    this.uniforms.uTop.value.setRGB(light.skyTop[0], light.skyTop[1], light.skyTop[2]);
    this.uniforms.uHorizon.value.setRGB(light.skyHorizon[0], light.skyHorizon[1], light.skyHorizon[2]);
    this.uniforms.uSun.value.set(light.dir.x, light.dir.y, light.dir.z);
    this.mesh.position.copy(focus);

    this.sun.position.copy(focus).addScaledVector(
      new THREE.Vector3(light.dir.x, light.dir.y, light.dir.z),
      70,
    );
    this.sun.target.position.copy(focus);
    this.sun.intensity = light.sunIntensity;
    this.sun.color.setRGB(light.sun[0], light.sun[1], light.sun[2]);
    this.ambient.intensity = light.ambient;
    this.hemi.intensity = light.hemi;
    this.hemi.color.setRGB(light.skyTop[0], light.skyTop[1], light.skyTop[2]);

    for (let i = 0; i < this.clouds.length; i++) {
      const cloud = this.clouds[i];
      cloud.position.x += dt * (1.2 + i * 0.15);
      if (cloud.position.x > focus.x + 180) cloud.position.x = focus.x - 180;
      const mat = cloud.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.18 + light.day * 0.28;
    }
    return light;
  }
}

function cloudTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.CanvasTexture(canvas);
  const g = ctx.createRadialGradient(64, 32, 8, 64, 32, 60);
  g.addColorStop(0, 'rgba(255,255,255,0.85)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
