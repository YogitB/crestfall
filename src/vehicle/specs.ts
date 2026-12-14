export type VehicleShape = 'jeep' | 'pickup' | 'truck' | 'buggy';

export interface VehicleSpec {
  id: string;
  name: string;
  blurb: string;
  price: number;
  shape: VehicleShape;
  paint: string;
  mass: number;
  engineForce: number;
  brakeForce: number;
  /** High-range top speed in m/s at street tire pressure, before upgrades. */
  maxSpeed: number;
  wheelRadius: number;
  bodyWidth: number;
  bodyHeight: number;
  bodyLength: number;
  wheelbase: number;
  track: number;
  suspensionRest: number;
  suspensionTravel: number;
  suspensionStiffness: number;
  /** Base frictionSlip, before surface and tire pressure. */
  friction: number;
  /** How easily side forces roll the chassis. Higher tips over sooner. */
  rollInfluence: number;
  /** Water depth, in meters, that drowns the stock air intake. */
  intake: number;
  dualRear: boolean;
}

export const VEHICLES: VehicleSpec[] = [
  {
    id: 'trail-wren',
    name: 'Trail Wren',
    blurb: 'Light, short, and happy on a ledge.',
    price: 0,
    shape: 'jeep',
    paint: 'canary',
    mass: 920,
    engineForce: 7200,
    brakeForce: 140,
    maxSpeed: 16,
    wheelRadius: 0.42,
    bodyWidth: 1.38,
    bodyHeight: 0.72,
    bodyLength: 3.15,
    wheelbase: 2.22,
    track: 1.52,
    suspensionRest: 0.46,
    suspensionTravel: 0.36,
    suspensionStiffness: 20,
    friction: 6,
    rollInfluence: 0.04,
    intake: 0.5,
    dualRear: false,
  },
  {
    id: 'sable',
    name: 'Sable',
    blurb: 'A long-bed pickup. More weight, more patience.',
    price: 260,
    shape: 'pickup',
    paint: 'sand',
    mass: 1480,
    engineForce: 4200,
    brakeForce: 120,
    maxSpeed: 23,
    wheelRadius: 0.43,
    bodyWidth: 1.48,
    bodyHeight: 0.74,
    bodyLength: 4.25,
    wheelbase: 2.95,
    track: 1.58,
    suspensionRest: 0.38,
    suspensionTravel: 0.26,
    suspensionStiffness: 32,
    friction: 2.55,
    rollInfluence: 0.07,
    intake: 0.55,
    dualRear: false,
  },
  {
    id: 'ironmule',
    name: 'Ironmule',
    blurb: 'Heavy axles. It climbs by refusing to hurry.',
    price: 520,
    shape: 'truck',
    paint: 'slate',
    mass: 2680,
    engineForce: 6200,
    brakeForce: 170,
    maxSpeed: 17,
    wheelRadius: 0.52,
    bodyWidth: 1.7,
    bodyHeight: 0.95,
    bodyLength: 5.05,
    wheelbase: 3.35,
    track: 1.82,
    suspensionRest: 0.44,
    suspensionTravel: 0.3,
    suspensionStiffness: 30,
    friction: 2.45,
    rollInfluence: 0.05,
    intake: 0.72,
    dualRear: true,
  },
  {
    id: 'kitfox',
    name: 'Kitfox',
    blurb: 'A wide buggy. Quick on the flats, nervous on a sidehill.',
    price: 320,
    shape: 'buggy',
    paint: 'canary',
    mass: 640,
    engineForce: 3000,
    brakeForce: 70,
    maxSpeed: 26,
    wheelRadius: 0.38,
    bodyWidth: 1.2,
    bodyHeight: 0.42,
    bodyLength: 2.7,
    wheelbase: 2.05,
    track: 1.72,
    suspensionRest: 0.34,
    suspensionTravel: 0.24,
    suspensionStiffness: 28,
    friction: 2.35,
    rollInfluence: 0.16,
    intake: 0.4,
    dualRear: false,
  },
];

export function vehicleById(id: string): VehicleSpec | undefined {
  return VEHICLES.find((vehicle) => vehicle.id === id);
}

export interface Paint {
  id: string;
  name: string;
  hex: string;
  price: number;
}

export const PAINTS: Paint[] = [
  { id: 'olive', name: 'Olive', hex: '#55633a', price: 0 },
  { id: 'sand', name: 'Sand', hex: '#c2a36a', price: 0 },
  { id: 'slate', name: 'Slate', hex: '#44525c', price: 0 },
  { id: 'canary', name: 'Canary', hex: '#e0a82e', price: 0 },
  { id: 'signal', name: 'Signal', hex: '#d24b2e', price: 25 },
  { id: 'frost', name: 'Frost', hex: '#d5dee3', price: 25 },
];

export function paintById(id: string): Paint | undefined {
  return PAINTS.find((paint) => paint.id === id);
}
