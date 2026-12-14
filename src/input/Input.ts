import { driveAxes } from './axes';

export type Action =
  | 'range'
  | 'diffFront'
  | 'diffRear'
  | 'psiDown'
  | 'psiUp'
  | 'winch'
  | 'recover'
  | 'camera'
  | 'photo'
  | 'interact'
  | 'journal'
  | 'pause'
  | 'mute'
  | 'help';

const KEY_ACTIONS: Record<string, Action> = {
  ShiftLeft: 'range',
  ShiftRight: 'range',
  KeyF: 'diffFront',
  KeyR: 'diffRear',
  BracketLeft: 'psiDown',
  BracketRight: 'psiUp',
  KeyX: 'winch',
  KeyV: 'recover',
  KeyC: 'camera',
  KeyP: 'photo',
  KeyE: 'interact',
  KeyJ: 'journal',
  KeyM: 'mute',
  Escape: 'pause',
  KeyH: 'help',
};

/**
 * Keyboard, a standard gamepad, and the on-screen buttons all write the
 * same throttle / steer / action values. The game never asks which device
 * it was.
 */
export class Input {
  throttle = 0;
  /** +1 is the driver's right. */
  steer = 0;
  brake = 0;
  handbrake = false;
  touchX = 0;
  touchY = 0;
  touchGas = 0;
  touchBrake = 0;

  private readonly down = new Set<string>();
  private readonly pressed = new Set<Action>();
  private gamepadWas = new Set<number>();
  private lookX = 0;
  private lookY = 0;
  private zoomDelta = 0;

  constructor() {
    window.addEventListener('keydown', (event) => {
      if (event.repeat) return;
      this.down.add(event.code);
      const action = KEY_ACTIONS[event.code];
      if (action) {
        this.pressed.add(action);
        event.preventDefault();
      }
      if (event.code.startsWith('Arrow') || event.code === 'Space') event.preventDefault();
    });
    window.addEventListener('keyup', (event) => {
      this.down.delete(event.code);
    });
    window.addEventListener('blur', () => this.down.clear());
    window.addEventListener(
      'wheel',
      (event) => {
        this.zoomDelta += Math.sign(event.deltaY);
        event.preventDefault();
      },
      { passive: false },
    );
  }

  bindLook(canvas: HTMLCanvasElement): void {
    canvas.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener('pointermove', (event) => {
      if ((event.buttons & 1) === 0) return;
      this.lookX += event.movementX;
      this.lookY += event.movementY;
    });
    canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  }

  bindTouch(root: HTMLElement): void {
    const stick = root.querySelector<HTMLElement>('[data-stick]');
    const knob = root.querySelector<HTMLElement>('[data-knob]');
    if (stick && knob) {
      const move = (event: PointerEvent) => {
        const rect = stick.getBoundingClientRect();
        const dx = (event.clientX - rect.left - rect.width / 2) / (rect.width / 2);
        const dy = (event.clientY - rect.top - rect.height / 2) / (rect.height / 2);
        this.touchX = clamp(dx);
        this.touchY = clamp(dy);
        knob.style.transform = `translate(${clamp(dx) * 28}px, ${clamp(dy) * 28}px)`;
      };
      stick.addEventListener('pointerdown', (event) => {
        stick.setPointerCapture(event.pointerId);
        move(event);
      });
      stick.addEventListener('pointermove', (event) => {
        if (stick.hasPointerCapture(event.pointerId)) move(event);
      });
      const reset = () => {
        this.touchX = 0;
        this.touchY = 0;
        knob.style.transform = 'translate(0, 0)';
      };
      stick.addEventListener('pointerup', reset);
      stick.addEventListener('pointercancel', reset);
    }
    root.querySelectorAll<HTMLElement>('[data-hold]').forEach((button) => {
      const hold = button.dataset.hold;
      const set = (value: number) => {
        if (hold === 'gas') this.touchGas = value;
        if (hold === 'brake') this.touchBrake = value;
      };
      button.addEventListener('pointerdown', (event) => {
        button.setPointerCapture(event.pointerId);
        set(1);
      });
      const clear = () => set(0);
      button.addEventListener('pointerup', clear);
      button.addEventListener('pointercancel', clear);
    });
    root.querySelectorAll<HTMLElement>('[data-action]').forEach((button) => {
      button.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        const action = button.dataset.action as Action | undefined;
        if (action) this.pressed.add(action);
      });
    });
    window.addEventListener('touchstart', () => document.body.classList.add('show-touch'), { once: true, passive: true });
  }

  consume(action: Action): boolean {
    if (!this.pressed.has(action)) return false;
    this.pressed.delete(action);
    return true;
  }

  takeLook(): { x: number; y: number } {
    const look = { x: this.lookX, y: this.lookY };
    this.lookX = 0;
    this.lookY = 0;
    return look;
  }

  takeZoom(): number {
    const zoom = this.zoomDelta;
    this.zoomDelta = 0;
    return zoom;
  }

  /** Call once per frame so gamepad edges and analog axes stay current. */
  poll(): void {
    const pad = navigator.getGamepads?.()[0] ?? null;
    const axes = driveAxes({
      keyForward: axisKey(this.down, ['KeyW', 'ArrowUp']),
      keyBack: axisKey(this.down, ['KeyS', 'ArrowDown']),
      keyLeft: axisKey(this.down, ['KeyA', 'ArrowLeft']),
      keyRight: axisKey(this.down, ['KeyD', 'ArrowRight']),
      touchX: this.touchX,
      touchY: this.touchY,
      touchGas: this.touchGas,
      touchBrake: this.touchBrake,
      padX: pad?.axes[0] ?? 0,
      padY: pad?.axes[1] ?? 0,
      padGas: pad?.buttons[7]?.value ?? 0,
      padBrake: pad?.buttons[6]?.value ?? 0,
    });
    this.handbrake = this.down.has('Space') || (pad?.buttons[1]?.pressed ?? false);
    const brake = Math.max(this.down.has('Space') ? 1 : 0, this.touchBrake);

    if (pad) {
      this.edgeButton(pad, 0, 'winch');
      this.edgeButton(pad, 2, 'recover');
      this.edgeButton(pad, 3, 'camera');
      this.edgeButton(pad, 4, 'diffFront');
      this.edgeButton(pad, 5, 'diffRear');
      this.edgeButton(pad, 9, 'pause');
      this.edgeButton(pad, 8, 'photo');
      this.edgeButton(pad, 12, 'range');
      this.edgeButton(pad, 14, 'psiDown');
      this.edgeButton(pad, 15, 'psiUp');
    }

    this.throttle = axes.throttle;
    this.steer = axes.steerRight;
    this.brake = clamp(brake);
  }

  private edgeButton(pad: Gamepad, index: number, action: Action): void {
    const pressed = pad.buttons[index]?.pressed ?? false;
    if (pressed && !this.gamepadWas.has(index)) this.pressed.add(action);
    if (pressed) this.gamepadWas.add(index);
    else this.gamepadWas.delete(index);
  }
}

function axisKey(down: Set<string>, codes: string[]): number {
  return codes.some((code) => down.has(code)) ? 1 : 0;
}

function clamp(value: number): number {
  return Math.max(-1, Math.min(1, value));
}
