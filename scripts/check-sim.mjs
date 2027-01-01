// Runs the hero simulation without a browser: nobody gets hit, and traffic never locks up.
import assert from "node:assert/strict";
import { LidarSim, CLS } from "../lib/lidarSim.ts";

const MINUTES = 10;
const dt = 1 / 30;
for (const seed of [1, 24, 99]) {
  const sim = new LidarSim({ columns: 90, beams: 12, capacity: 20_000, seed });
  let stopped = 0;
  let longestStop = 0;
  let closest = Infinity;
  let guests = 0;
  let yields = 0;
  let was = false;
  for (let i = 0; i < (MINUTES * 60) / dt; i++) {
    if (i % 200 === 0) {
      sim.addHuman(i % 400 ? 3 : -3, sim.ego.z - ((i / 200) * 7) % 60);
      guests++;
    }
    sim.step(dt);
    const cars = [sim.ego, ...sim.cars];
    for (const car of cars) {
      assert.ok(Number.isFinite(car.z) && car.v >= 0);
      for (const ped of sim.peds) {
        const dx = Math.max(0, Math.abs(ped.x - car.x) - 0.95);
        const dz = Math.max(0, Math.abs(ped.z - car.z) - 2.25);
        closest = Math.min(closest, Math.hypot(dx, dz));
      }
      for (const other of cars)
        if (other !== car && other.dir === car.dir) assert.ok(Math.abs(other.z - car.z) > 4.5, `cars overlap, seed ${seed}`);
    }
    if (sim.yielding && !was) yields++;
    was = sim.yielding;
    stopped = sim.ego.v < 0.1 ? stopped + dt : 0;
    longestStop = Math.max(longestStop, stopped);
  }
  const classes = new Set(Array.from({ length: sim.capacity }, (_, i) => sim.points[i * 4 + 3]));
  console.log({ seed, km: -sim.ego.z / 1000, closest, longestStop, yields, guests, peds: sim.peds.length });
  assert.ok(closest > 0.3, "a person was hit");
  assert.ok(longestStop < 60, "traffic is stuck");
  assert.ok(-sim.ego.z > 500);
  assert.equal(classes.size, Object.keys(CLS).length);
}
const big = new LidarSim();
const t = performance.now();
for (let i = 0; i < 600; i++) big.step(1 / 60);
console.log("ms per 60fps frame", ((performance.now() - t) / 600).toFixed(2), "points/s", Math.round(big.pointsPerSecond));
