import { describe, expect, it } from "vitest";
import { brakeForce } from "@/lib/dashboard";
import { DRIVE_MAPS, collides, driveMap, driftPoints, driftStep, isOffRoad, lateralStep, offRoadDrag, playerVehicle, ROAD_HALF, updateTraffic } from "@/lib/highway";
import { engineById } from "@/lib/engines";

describe("highway test drive", () => {
  it("steering right moves the car right on a straight bit", () => {
    // find a near-straight distance so curve drift is tiny
    const x = lateralStep(0, 1, 20, 0, 1);
    expect(x).toBeGreaterThan(3);
  });

  it("a stopped car does not move sideways when steering", () => {
    expect(lateralStep(0, 1, 0, 500, 1)).toBe(0);
  });

  it("leaving the road slows you down, staying on it does not", () => {
    expect(isOffRoad(0)).toBe(false);
    expect(isOffRoad(ROAD_HALF)).toBe(true);
    expect(offRoadDrag(0, 30)).toBe(0);
    expect(offRoadDrag(ROAD_HALF + 1, 30)).toBeGreaterThan(0);
  });

  it("hits a car in the same lane but not one in the next lane", () => {
    expect(collides(0, 100, { id: 1, z: 102, lane: 0, v: 20, paint: 0, kind: "car" })).toBe(true);
    expect(collides(0, 100, { id: 1, z: 102, lane: 1, v: 20, paint: 0, kind: "car" })).toBe(false);
  });

  it("full brake stops the car at about 0.9 g", () => {
    expect(brakeForce(1, 1000)).toBeCloseTo(8829, 0);
    expect(brakeForce(0, 1000)).toBe(0);
  });

  it("always keeps traffic on the road ahead", () => {
    const cars = updateTraffic([], 0, 0.016, () => 0.5);
    expect(cars.length).toBe(7);
    expect(cars.every((c) => c.z > 0)).toBe(true);
  });

  it("offers four maps and keeps the drift circuit wide and traffic-free", () => {
    expect(DRIVE_MAPS).toHaveLength(4);
    expect(driveMap("circuit").roadHalf).toBe(7);
    expect(driveMap("circuit").traffic).toBe(false);
    expect(driveMap("mountain").roadHalf).toBe(4.2);
  });

  it("holding drift increases the slide but cannot move a stopped car", () => {
    const normal = lateralStep(0, 0.5, 20, 0, 1, "circuit");
    const sliding = driftStep(0, 0.5, 20, 0, 1, true, "circuit");
    expect(sliding.x).toBeGreaterThan(normal);
    expect(sliding.yaw).toBeGreaterThan(0);
    expect(driftStep(0, 1, 0, 0, 1, true, "circuit")).toEqual({ x: 0, yaw: 0, slipping: false });
  });

  it("scores only on-road drifting above the minimum speed", () => {
    expect(driftPoints(20, 1, true, 1, false)).toBe(40);
    expect(driftPoints(20, 1, true, 1, true)).toBe(0);
    expect(driftPoints(7, 1, true, 1, false)).toBe(0);
    expect(driftPoints(20, 1, false, 1, false)).toBe(0);
  });

  it("matches vehicle shape and size to the selected engine", () => {
    expect(playerVehicle(engineById("moto")).scale).toBeLessThan(playerVehicle(engineById("v8")).scale);
    expect(playerVehicle(engineById("truck")).scale).toBeGreaterThan(playerVehicle(engineById("v8")).scale);
    expect(playerVehicle(engineById("truck")).kind).toBe("truck");
    expect(playerVehicle(engineById("tb48")).kind).toBe("suv");
  });
});
