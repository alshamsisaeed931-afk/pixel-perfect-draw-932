// Pure, browser-safe helpers for the driving maps (no canvas, no audio).
import type { Engine } from "./engines";

export const LANE_W = 3.5;
export const ROAD_HALF = LANE_W * 1.5; // 3 lanes
export const CAR_W = 1.8;
export const CAR_L = 4.4;

export type TrafficCar = { id: number; z: number; lane: -1 | 0 | 1; v: number; paint: number; kind: "car" | "suv" | "truck" };
export const PAINTS = 6;

export type DriveMapId = "highway" | "circuit" | "desert" | "mountain";
export type DriveMap = {
  id: DriveMapId; name: string; description: string; roadHalf: number;
  curve: number; traffic: boolean; scenery: "highway" | "circuit" | "desert" | "mountain";
};
export const DRIVE_MAPS: DriveMap[] = [
  { id: "highway", name: "Highway", description: "Three lanes, traffic and fast sweepers.", roadHalf: ROAD_HALF, curve: 1, traffic: true, scenery: "highway" },
  { id: "circuit", name: "Drift Circuit", description: "A wide, traffic-free track with tight technical bends.", roadHalf: 7, curve: 1.65, traffic: false, scenery: "circuit" },
  { id: "desert", name: "Desert Run", description: "Open sand and long, high-speed corners.", roadHalf: 6, curve: 0.7, traffic: true, scenery: "desert" },
  { id: "mountain", name: "Mountain Pass", description: "A narrow, winding climb with no traffic.", roadHalf: 4.2, curve: 1.45, traffic: false, scenery: "mountain" },
];
export const driveMap = (id: DriveMapId): DriveMap => DRIVE_MAPS.find((m) => m.id === id) ?? DRIVE_MAPS[0]!;

/** Length (m) of each traffic vehicle type, used for collisions. */
export const carLength = (c: Pick<TrafficCar, "kind">) => (c.kind === "truck" ? 10 : CAR_L);

/** Road curvature at a distance along the selected map. */
export function curveAt(dist: number, mapId: DriveMapId = "highway") {
  const map = driveMap(mapId);
  let c = (Math.sin(dist / 420) * 0.5 + Math.sin(dist / 160 + 1.3) * 0.2) * map.curve;
  if (mapId === "circuit") c += Math.sin(dist / 105) * 0.28;
  if (mapId === "mountain") c += Math.sin(dist / 230 + 0.7) * 0.2;
  return Math.max(-0.95, Math.min(0.95, c));
}

/** Visual lateral offset of the road centre `ahead` metres in front of the car. */
export function roadOffset(dist: number, ahead: number, mapId: DriveMapId = "highway") {
  return 0.5 * curveAt(dist, mapId) * 0.004 * ahead * ahead;
}

/**
 * Moves the car sideways. Steering (-1 left … 1 right) pushes the car across lanes,
 * scaled by speed; bends push it towards the outside so the driver must steer through them.
 */
export function lateralStep(x: number, steer: number, speed: number, dist: number, dt: number, mapId: DriveMapId = "highway") {
  const v = Math.abs(speed), half = driveMap(mapId).roadHalf;
  const steerRate = steer * Math.min(v, 40) * 0.25;
  const drift = curveAt(dist, mapId) * v * v * 0.004;
  return Math.max(-half - 3, Math.min(half + 3, x + (steerRate - drift) * dt));
}

/** Holding drift increases steering angle and rear-wheel slip without moving a stopped car. */
export function driftStep(x: number, steer: number, speed: number, dist: number, dt: number, held: boolean, mapId: DriveMapId = "highway") {
  const slipping = held && Math.abs(speed) > 6 && Math.abs(steer) > 0.08;
  return {
    x: lateralStep(x, steer * (held ? 1.65 : 1), speed, dist, dt, mapId),
    yaw: slipping ? steer * Math.min(0.48, Math.abs(speed) * 0.018) : 0,
    slipping,
  };
}

/** Extra drivetrain drag (N) while the rear tires are sliding. */
export const driftDrag = (speed: number) => 180 + Math.abs(speed) * 22;

/** Drift score earned this frame; only real on-road slides above 8 m/s count. */
export function driftPoints(speed: number, steer: number, held: boolean, dt: number, offRoad: boolean) {
  return held && !offRoad && Math.abs(speed) > 8 ? Math.abs(steer) * Math.abs(speed) * dt * 2 : 0;
}

/** Engine mass and vehicle category determine the chase-car silhouette and size. */
export function playerVehicle(engine: Pick<Engine, "mass" | "cat">) {
  const scale = Math.max(0.68, Math.min(1.25, 0.55 + Math.sqrt(engine.mass) / 100));
  const kind: TrafficCar["kind"] = engine.cat === "Off-Road" ? "suv" : engine.mass >= 2400 || (engine.cat === "Diesel" && engine.mass > 2000) ? "truck" : "car";
  return { kind, scale };
}

const kindFor = (r: number): TrafficCar["kind"] => (r < 0.15 ? "truck" : r < 0.4 ? "suv" : "car");

export const isOffRoad = (x: number, mapId: DriveMapId = "highway") => Math.abs(x) > driveMap(mapId).roadHalf - CAR_W / 2;

/** Extra drag force (N) from driving off the asphalt. */
export const offRoadDrag = (x: number, speed: number, mapId: DriveMapId = "highway") => (isOffRoad(x, mapId) ? 900 + Math.abs(speed) * 60 : 0);

/** True when the player's car (at road x `px`, distance `pz`) overlaps a traffic car. */
export function collides(px: number, pz: number, car: TrafficCar) {
  return car.z - pz < CAR_L && pz - car.z < carLength(car) && Math.abs(car.lane * LANE_W - px) < CAR_W;
}

/** Keeps a few traffic cars ahead of the player, dropping ones far behind. */
export function updateTraffic(cars: TrafficCar[], pz: number, dt: number, rand = Math.random, nextId = { n: 1 }) {
  const moved = cars.map((c) => ({ ...c, z: c.z + c.v * dt })).filter((c) => c.z > pz - 60 && c.z < pz + 900);
  while (moved.length < 7) {
    const far = moved.reduce((m, c) => Math.max(m, c.z), pz + 60);
    moved.push({ id: nextId.n++, z: far + 40 + rand() * 90, lane: (Math.floor(rand() * 3) - 1) as -1 | 0 | 1, v: 16 + rand() * 14, paint: Math.floor(rand() * PAINTS), kind: kindFor(rand()) });
  }
  return moved;
}
