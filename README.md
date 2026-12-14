# Crestfall

A 3D off-road crawler you can play in the browser. Start at a lakeside camp, crawl a 4x4 through mud and river crossings, and keep going until the ground turns to snow.

No clock. No finish line you have to beat. The mountain is the whole game.

Play it: [https://yogitb.github.io/crestfall/](https://yogitb.github.io/crestfall/)

A portfolio project by [Yogit Bharane](https://github.com/YogitB).

![The title screen, with the mountain behind it](docs/menu.png)

## Features

- One open mountain: forest and a lake at the bottom, rock in the middle, snow on top
- Four original trucks (a light jeep, a pickup, a heavy truck, a buggy) with a raycast suspension that articulates over boulders
- Low range and high range, front and rear diff locks, and tire pressure you can air down for grip
- Mud that drags you, and rivers deep enough to stall the engine unless you fit a snorkel
- A winch with a visible cable that pulls you to the nearest tree or rock
- 18 landmarks and 5 marked trails, from an easy camp loop to a glacier climb
- A camp garage: buy trucks, lift kits, tires, a snorkel, engine power, a stronger winch, and paint
- Progress saved in `localStorage`
- Chase camera and a free orbit camera, photo mode, a day/night cycle, dust, tire marks, and an engine note that follows RPM
- Keyboard, a standard gamepad, and a simple touch layout

![The Trail Wren at the Camp Loop gate](docs/driving.png)

![Low range on the boulder slope](docs/rocks.png)

## Controls

| Key | Action |
| --- | --- |
| W A S D or arrows | Drive and steer |
| Space | Brake |
| Shift | Toggle low range / high range |
| F / R | Lock the front diff / rear diff |
| [ ] | Lower / raise tire pressure |
| X | Winch to the nearest tree or rock |
| V | Recover, back onto the wheels |
| C | Chase camera / orbit camera |
| Drag, scroll | Orbit and zoom |
| P | Photo mode (hides the HUD) |
| Esc, then Invert camera Y | Dragging up pitches the view down |
| E | Garage, when you are at camp |
| J | Trail journal |
| M | Mute |
| Esc | Pause |

On a gamepad: right trigger to drive, left trigger to brake, bumpers for the diffs, A to winch, X to recover, Y for the camera. On a phone, a stick and a few buttons show up after the first touch.

![The camp garage](docs/garage.png)

## How the truck works

The truck is a [cannon-es](https://github.com/pmndrs/cannon-es) raycast vehicle. There is no spring mesh for the suspension. Each wheel shoots a ray down at the ground. A spring along that ray holds the chassis up, and friction at the hit pushes the truck around. Because the four rays are independent, one wheel can climb a boulder while the others stay down. That is the articulation you see, including the axle that tilts between the tires.

What the driver changes is all in `src/vehicle/physics.ts`, and it is plain functions so it can be unit tested:

- **Low range** multiplies engine force and cuts top speed. High range does the opposite. Steep ground wants low range.
- **Diff locks.** An open diff sends torque to the tire that spins easiest. If one tire on an axle is in the air or in mud, that axle does nothing. A locked diff gives the torque to the tire that still has ground.
- **Tire pressure.** Aired-down tires get a grip bonus and a lower top speed. Street pressure is faster and slipperier.
- **Water.** Each truck has an intake height. Deeper than that, the engine force drops to zero until you drive back out. A snorkel raises the limit. The middle of the lake is deep enough to stall even a snorkel.
- **Mud** adds drag that grows with speed, and the tires have much less grip there.

The chassis can still roll. `V` puts it back on its wheels. On flat ground the game cancels a stray yaw moment from the raycast solver so the truck tracks straight when you are not steering. On a side slope it will still tip.

## How the winch works

A winch cable is a spring that only pulls. Press `X` and the truck looks up the nearest tree or rock within range (those anchors live in a grid, so it does not scan the whole forest). The motor shortens the cable's rest length a little every physics step. While the cable is longer than that rest length it is tight, and the force along it is `stiffness * stretch`, capped at the winch rating. Slack cable pulls with nothing. The yellow ring marks the anchor you are about to hook. The pull is applied at the center of mass so a short truck does not instantly loop onto its roof, and it lets go of the pull if the truck is already tipping.

![Winch hooked to a tree](docs/winch.png)

## Tech stack

- [Vite](https://vitejs.dev/) and TypeScript
- [Three.js](https://threejs.org/) for rendering
- [cannon-es](https://github.com/pmndrs/cannon-es) for the heightfield, the boulders, and the raycast vehicle
- [Vitest](https://vitest.dev/) for the traction math, the garage, and the save file
- WebAudio for the engine, no audio files

The build uses a relative `base`, so the same `dist/` works on GitHub project pages and at a domain root. Trees and small rocks are instanced, far trunks are dropped, the pixel ratio is capped at 1.5, and only the sun casts shadows.

## Run it locally

You need Node 20 or newer.

```bash
npm install
npm run dev
```

Then open the URL Vite prints (usually http://127.0.0.1:5173/).

```bash
npm test
npm run build
npm run preview
```

## Project map

| Path | What it is |
| --- | --- |
| `src/terrain/world.ts` | The mountain as a function: hills, lake, river, mud |
| `src/terrain/collider.ts` | The same heights, turned into a cannon heightfield |
| `src/vehicle/physics.ts` | Diffs, gears, tire pressure, water, mud |
| `src/vehicle/rig.ts` | The raycast vehicle |
| `src/winch/cable.ts` | The cable spring |
| `src/garage/progression.ts` | Coins, trails, upgrades |
| `src/garage/save.ts` | `localStorage`, including bad data |
| `src/game/Game.ts` | The frame loop that ties it together |

## Tests

`npm test` covers:

- Open diff versus locked diff, including a wheel in the air
- Tire pressure, low range, water stall, snorkel, and mud drag
- What each upgrade changes on the truck
- Buying trucks, upgrades, and paint, and finding a landmark only once
- Save round-trip, and a corrupt or outdated save falling back to a new game
- The ford being shallower than the intake, the lake being deeper than a snorkel, and the truck actually driving forward on the camp pad

## Deploy

Pushing to `main` runs `.github/workflows/deploy.yml`. It installs, tests, builds, and deploys `dist/` to GitHub Pages. The repo's Pages setting has to use GitHub Actions as the source (the same setup as [twelve-yards](https://github.com/YogitB/twelve-yards)).

## Limits

- It is single-player. There is no server, so friends are on their own mountain.
- The trucks, trees, and rocks are built from simple shapes, not scanned models.
- Some slopes, especially the river banks, will roll you. That is recoverable with `V` and the winch.
- Touch controls are a stick plus a few buttons, not a full mobile layout.

## License

MIT. Copyright 2026 Yogit Bharane (YogitB). See [LICENSE](LICENSE).
