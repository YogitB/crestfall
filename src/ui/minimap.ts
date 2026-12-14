import { MAP_HALF, MAP_SIZE, SNOW_LINE, terrainHeight } from '../terrain/world';
import { LANDMARKS, TRAILS } from '../terrain/map';
import type { SaveData } from '../garage/save';

export class Minimap {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly back: HTMLCanvasElement;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('minimap canvas unavailable');
    this.ctx = ctx;
    this.back = document.createElement('canvas');
    this.back.width = 96;
    this.back.height = 96;
    this.paintBackground();
  }

  private paintBackground(): void {
    const g = this.back.getContext('2d');
    if (!g) return;
    const image = g.createImageData(96, 96);
    for (let y = 0; y < 96; y++) {
      for (let x = 0; x < 96; x++) {
        const wx = -MAP_HALF + (x / 95) * MAP_SIZE;
        const wz = -MAP_HALF + (y / 95) * MAP_SIZE;
        const h = terrainHeight(wx, wz);
        const t = Math.max(0, Math.min(1, h / (SNOW_LINE + 25)));
        const i = (y * 96 + x) * 4;
        image.data[i] = 30 + t * 150;
        image.data[i + 1] = 50 + (1 - t) * 40 + t * 40;
        image.data[i + 2] = 32 + t * 30;
        image.data[i + 3] = 255;
      }
    }
    g.putImageData(image, 0, 0);
  }

  draw(x: number, z: number, heading: number, save: SaveData, activeTrail: string | null): void {
    const ctx = this.ctx;
    const size = this.canvas.width;
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(this.back, 0, 0, size, size);
    for (const mark of LANDMARKS) {
      const p = this.project(mark.x, mark.z, size);
      ctx.fillStyle = save.found.includes(mark.id) ? 'rgba(244,239,228,0.35)' : '#f0a202';
      ctx.fillRect(p.x - 1.5, p.y - 1.5, 3, 3);
    }
    for (const trail of TRAILS) {
      const start = this.project(trail.start.x, trail.start.z, size);
      const finish = this.project(trail.finish.x, trail.finish.z, size);
      ctx.fillStyle = activeTrail === trail.id ? '#f4efe4' : '#7dcea0';
      ctx.fillRect(start.x - 2, start.y - 2, 4, 4);
      ctx.fillStyle = '#f0a202';
      ctx.fillRect(finish.x - 2, finish.y - 2, 4, 4);
    }
    const player = this.project(x, z, size);
    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.rotate(heading);
    ctx.fillStyle = '#f4efe4';
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(4, 5);
    ctx.lineTo(-4, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private project(x: number, z: number, size: number): { x: number; y: number } {
    return {
      x: ((x + MAP_HALF) / MAP_SIZE) * size,
      y: ((z + MAP_HALF) / MAP_SIZE) * size,
    };
  }
}
