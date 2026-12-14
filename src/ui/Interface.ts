import { LANDMARKS, TRAILS } from '../terrain/map';
import { PAINTS, VEHICLES, paintById } from '../vehicle/specs';
import { UPGRADE_BLURB, UPGRADE_LABEL, upgradeCost, type UpgradeKey } from '../vehicle/upgrades';
import type { SaveData } from '../garage/save';

export interface Handlers {
  play(): void;
  resume(): void;
  quit(): void;
  recover(): void;
  camp(): void;
  buyVehicle(id: string): void;
  driveVehicle(id: string): void;
  buyUpgrade(key: UpgradeKey): void;
  buyPaint(id: string): void;
  selectPaint(id: string): void;
  dismiss(which: 'help' | 'journal'): void;
  setInvertY(on: boolean): void;
}

export interface HudState {
  speed: number;
  lowRange: boolean;
  frontLock: boolean;
  rearLock: boolean;
  psi: number;
  coins: number;
  stalled: boolean;
  hint: string;
  toast: string;
  winch: string;
  trail: string;
  found: number;
  heading: number;
}

const CONTROLS = [
  ['W A S D', 'Drive and steer'],
  ['Space', 'Brake'],
  ['Shift', 'Low range / high range'],
  ['F / R', 'Front diff / rear diff'],
  ['[ ]', 'Tire pressure'],
  ['X', 'Winch to the nearest tree or rock'],
  ['V', 'Recover, back onto the wheels'],
  ['C', 'Chase camera / orbit camera'],
  ['Drag', 'Orbit the camera'],
  ['P', 'Photo mode'],
  ['E', 'Garage, at camp'],
  ['J', 'Trail journal'],
  ['M', 'Mute'],
  ['Esc', 'Pause'],
];

export class Interface {
  readonly root: HTMLElement;
  readonly minimap: HTMLCanvasElement;
  private readonly hud: HTMLElement;
  private save: SaveData | null = null;

  constructor(parent: HTMLElement, private readonly handlers: Handlers) {
    this.root = document.createElement('div');
    this.root.innerHTML = `
      <div id="menu" class="panel screen">
        <p class="eyebrow">An open mountain</p>
        <h1>Crestfall</h1>
        <p class="tag">From the lakeshore to the glacier. Nothing to beat but the hill.</p>
        <div class="menu-actions">
          <button data-ui="play" class="primary">Drive</button>
          <button data-ui="help">Controls</button>
        </div>
        <ol class="steps">
          <li>Learn the truck on the flats around camp.</li>
          <li>Low range, diff locks, and soft tires are how a hill gets climbed.</li>
          <li>When the mud wins, winch off a tree.</li>
        </ol>
        <p class="credit">A portfolio project by Yogit Bharane</p>
      </div>
      <div id="help" class="panel screen hidden"></div>
      <div id="pause" class="panel screen hidden">
        <h2>Paused</h2>
        <div class="menu-actions">
          <button data-ui="resume" class="primary">Keep driving</button>
          <button data-ui="recover">Recover</button>
          <button data-ui="camp">Return to camp</button>
          <button data-ui="help">Controls</button>
          <button data-ui="quit">Title</button>
        </div>
        <label class="check"><input type="checkbox" data-invert-y /> Invert camera Y</label>
      </div>
      <div id="journal" class="panel screen hidden"></div>
      <div id="garage" class="panel screen garage hidden"></div>
      <div id="hud">
        <div class="cluster speed">
          <div class="readout"><b data-speed>0</b><span>km/h</span></div>
          <div class="pills">
            <em data-range>HI</em>
            <em data-front class="off">F</em>
            <em data-rear class="off">R</em>
            <em data-psi>22 psi</em>
          </div>
        </div>
        <div class="compass"><i data-needle></i><b data-dir>N</b></div>
        <div class="cluster coins"><b data-coins>0</b><span>coins</span><small data-found></small></div>
        <p class="hint" data-hint></p>
        <p class="toast" data-toast></p>
        <p class="trail" data-trail></p>
        <p class="stall hidden" data-stall>Engine stalled — water in the intake</p>
        <div class="minimap-wrap"><canvas data-map width="168" height="168"></canvas><em data-winch>NO ANCHOR</em></div>
        <p class="photo-hint">P to leave photo mode</p>
        <div class="touch">
          <div class="stick" data-stick><i data-knob></i></div>
          <div class="touch-actions">
            <button data-hold="gas">GAS</button>
            <button data-hold="brake">BRAKE</button>
            <button data-action="winch">WINCH</button>
            <button data-action="range">RANGE</button>
            <button data-action="recover">FLIP</button>
          </div>
        </div>
      </div>
    `;
    parent.append(this.root);
    const map = this.root.querySelector<HTMLCanvasElement>('[data-map]');
    if (!map) throw new Error('minimap missing');
    this.minimap = map;
    this.hud = this.root.querySelector('#hud') as HTMLElement;
    this.root.querySelector('[data-ui="play"]')?.addEventListener('click', () => handlers.play());
    this.root.querySelectorAll('[data-ui="help"]').forEach((button) => {
      button.addEventListener('click', () => this.showHelp(true));
    });
    this.root.querySelector('[data-ui="resume"]')?.addEventListener('click', () => handlers.resume());
    this.root.querySelector('[data-ui="recover"]')?.addEventListener('click', () => handlers.recover());
    this.root.querySelector('[data-ui="camp"]')?.addEventListener('click', () => handlers.camp());
    this.root.querySelector('[data-ui="quit"]')?.addEventListener('click', () => handlers.quit());
    this.root.querySelector<HTMLInputElement>('[data-invert-y]')?.addEventListener('change', (event) => {
      const box = event.currentTarget;
      if (box instanceof HTMLInputElement) handlers.setInvertY(box.checked);
    });
    this.fillHelp();
  }

  showMenu(show: boolean): void {
    this.toggle('#menu', show);
    this.hud.classList.toggle('hidden', show);
  }

  showHelp(show: boolean): void {
    this.toggle('#help', show);
  }

  showPause(show: boolean, invertCameraY = false): void {
    this.toggle('#pause', show);
    const box = this.root.querySelector<HTMLInputElement>('[data-invert-y]');
    if (box) box.checked = invertCameraY;
  }

  showJournal(show: boolean, save: SaveData): void {
    this.toggle('#journal', show);
    if (!show) return;
    const panel = this.root.querySelector('#journal');
    if (!panel) return;
    panel.innerHTML = `
      <h2>Journal</h2>
      <p class="tag">${save.found.length} / ${LANDMARKS.length} landmarks · ${save.trails.length} / ${TRAILS.length} trails</p>
      <ul class="list">
        ${TRAILS.map((trail) => `<li><b>${trail.name}</b> <em>${trail.difficulty}</em><span>${save.trails.includes(trail.id) ? 'done' : trail.blurb}</span></li>`).join('')}
      </ul>
      <ul class="list marks">
        ${LANDMARKS.map((mark) => `<li>${save.found.includes(mark.id) ? mark.name : 'Undiscovered'} <em>${save.found.includes(mark.id) ? `+${mark.coins}` : ''}</em></li>`).join('')}
      </ul>
      <button data-close>Close</button>
    `;
    panel.querySelector('[data-close]')?.addEventListener('click', () => {
      this.showJournal(false, save);
      this.handlers.dismiss('journal');
    });
  }

  showGarage(show: boolean, save: SaveData | null): void {
    this.toggle('#garage', show);
    if (!show || !save) return;
    this.save = save;
    const panel = this.root.querySelector('#garage');
    if (!panel) return;
    const current = save.vehicleId;
    const levels = save.upgrades[current];
    const keys: UpgradeKey[] = ['lift', 'tires', 'snorkel', 'engine', 'winch'];
    panel.innerHTML = `
      <header><h2>Garage</h2><b>${save.coins} coins</b></header>
      <div class="cards">
        ${VEHICLES.map((vehicle) => {
          const owned = save.owned.includes(vehicle.id);
          const driving = current === vehicle.id;
          return `<article class="${driving ? 'driving' : ''}">
            <h3>${vehicle.name}</h3>
            <p>${vehicle.blurb}</p>
            ${owned
              ? `<button data-drive="${vehicle.id}" ${driving ? 'disabled' : ''}>${driving ? 'Out on the hill' : 'Drive'}</button>`
              : `<button data-buy-vehicle="${vehicle.id}">Buy · ${vehicle.price}</button>`}
          </article>`;
        }).join('')}
      </div>
      <h3>Upgrades for ${VEHICLES.find((vehicle) => vehicle.id === current)?.name}</h3>
      <ul class="list">
        ${keys.map((key) => {
          const level = levels?.[key] ?? 0;
          const cost = upgradeCost(key, level);
          return `<li><b>${UPGRADE_LABEL[key]}</b> <em>Lv ${level}</em><span>${UPGRADE_BLURB[key]}</span>
            ${cost == null ? '<i>Max</i>' : `<button data-upgrade="${key}">${cost} coins</button>`}
          </li>`;
        }).join('')}
      </ul>
      <div class="swatches">
        ${PAINTS.map((paint) => {
          const owned = save.ownedPaints.includes(paint.id);
          const selected = save.paint[current] === paint.id;
          return `<button data-paint="${paint.id}" class="${selected ? 'selected' : ''}" style="--swatch:${paint.hex}" title="${paint.name}">
            ${owned ? paint.name : paint.price}
          </button>`;
        }).join('')}
      </div>
      <button data-close>Close the doors</button>
    `;
    panel.querySelectorAll<HTMLButtonElement>('[data-buy-vehicle]').forEach((button) => {
      button.addEventListener('click', () => this.handlers.buyVehicle(button.dataset.buyVehicle ?? ''));
    });
    panel.querySelectorAll<HTMLButtonElement>('[data-drive]').forEach((button) => {
      button.addEventListener('click', () => this.handlers.driveVehicle(button.dataset.drive ?? ''));
    });
    panel.querySelectorAll<HTMLButtonElement>('[data-upgrade]').forEach((button) => {
      button.addEventListener('click', () => this.handlers.buyUpgrade(button.dataset.upgrade as UpgradeKey));
    });
    panel.querySelectorAll<HTMLButtonElement>('[data-paint]').forEach((button) => {
      button.addEventListener('click', () => {
        const id = button.dataset.paint ?? '';
        if (this.save?.ownedPaints.includes(id)) this.handlers.selectPaint(id);
        else this.handlers.buyPaint(id);
      });
    });
    panel.querySelector('[data-close]')?.addEventListener('click', () => this.handlers.resume());
  }

  setHud(state: HudState): void {
    this.text('[data-speed]', String(Math.round(Math.abs(state.speed) * 3.6)));
    this.text('[data-range]', state.lowRange ? 'LO' : 'HI');
    this.mark('[data-front]', state.frontLock);
    this.mark('[data-rear]', state.rearLock);
    this.text('[data-psi]', `${Math.round(state.psi)} psi`);
    this.text('[data-coins]', String(state.coins));
    this.text('[data-found]', `${state.found}/${LANDMARKS.length}`);
    this.text('[data-hint]', state.hint);
    this.text('[data-toast]', state.toast);
    this.text('[data-trail]', state.trail);
    this.text('[data-winch]', state.winch);
    const stall = this.root.querySelector('[data-stall]');
    stall?.classList.toggle('hidden', !state.stalled);
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const index = Math.round(((state.heading % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) / (Math.PI / 4)) % 8;
    this.text('[data-dir]', dirs[index] ?? 'N');
    const needle = this.root.querySelector<HTMLElement>('[data-needle]');
    if (needle) needle.style.transform = `rotate(${state.heading}rad)`;
  }

  setPhoto(on: boolean): void {
    document.body.classList.toggle('photo', on);
  }

  private fillHelp(): void {
    const panel = this.root.querySelector('#help');
    if (!panel) return;
    panel.innerHTML = `
      <h2>Controls</h2>
      <ul class="list">${CONTROLS.map(([key, what]) => `<li><b>${key}</b><span>${what}</span></li>`).join('')}</ul>
      <p class="tag">A gamepad works too: triggers to drive, bumpers for the diffs, A to winch, X to recover.</p>
      <button data-close>Back</button>
    `;
    panel.querySelector('[data-close]')?.addEventListener('click', () => {
      this.showHelp(false);
      this.handlers.dismiss('help');
    });
  }

  private toggle(selector: string, show: boolean): void {
    this.root.querySelector(selector)?.classList.toggle('hidden', !show);
  }

  private text(selector: string, value: string): void {
    const node = this.root.querySelector(selector);
    if (node && node.textContent !== value) node.textContent = value;
  }

  private mark(selector: string, on: boolean): void {
    this.root.querySelector(selector)?.classList.toggle('off', !on);
  }
}

export function paintHex(id: string): string {
  return paintById(id)?.hex ?? '#55633a';
}
