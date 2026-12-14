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
  steer = 0;
  brake = 0;
  handbrake = false;
  touchThrottle = 0;
  touchBrake = 0;
  touchSteer = 0;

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
        this.touchSteer = clamp(dx);
        this.touchThrottle = clamp(-dy);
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
        this.touchSteer = 0;
        this.touchThrottle = 0;
        knob.style.transform = 'translate(0, 0)';
      };
      stick.addEventListener('pointerup', reset);
      stick.addEventListener('pointercancel', reset);
    }
    root.querySelectorAll<HTMLElement>('[data-hold]').forEach((button) => {
      const hold = button.dataset.hold;
      const set = (value: number) => {
        if (hold === 'gas') this.touchThrottle = Math.max(this.touchThrottle, value);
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
    const pad = navigator.getGamepads?.()[0];
    let throttle = axisKey(this.down, ['KeyW', 'ArrowUp']) - axisKey(this.down, ['KeyS', 'ArrowDown']);
    let steer = axisKey(this.down, ['KeyD', 'ArrowRight']) - axisKey(this.down, ['KeyA', 'ArrowLeft']);
    let brake = this.down.has('Space') ? 1 : 0;
    this.handbrake = this.down.has('Space');

    if (Math.abs(this.touchThrottle) > 0.1) throttle = this.touchThrottle;
    if (this.touchBrake > 0) {
      brake = this.touchBrake;
      if (throttle > 0) throttle = 0;
    }
    if (Math.abs(this.touchSteer) > 0.08) steer = this.touchSteer;

    if (pad) {
      const axisX = pad.axes[0] ?? 0;
      const axisY = pad.axes[1] ?? 0;
      if (Math.abs(axisX) > 0.12) steer = axisX;
      if (axisY < -0.12) throttle = Math.max(throttle, -axisY);
      const gas = pad.buttons[7]?.value ?? 0;
      const reverse = pad.buttons[6]?.value ?? 0;
      if (gas > 0.05) throttle = Math.max(throttle, gas);
      if (reverse > 0.05) {
        brake = Math.max(brake, reverse);
        if (gas < 0.05) throttle = Math.min(throttle, -reverse);
      }
      if (pad.buttons[1]?.pressed) this.handbrake = true;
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

    this.throttle = clamp(throttle);
    this.steer = clamp(steer);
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
